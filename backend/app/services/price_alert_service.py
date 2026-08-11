from datetime import datetime, timezone

_CONDITION_LABELS = {
    "price_above": "Price rises above",
    "price_below": "Price falls below",
    "percent_change_up": "Gains more than",
    "percent_change_down": "Drops more than",
}


def is_triggered(
    condition: str,
    threshold: float,
    price: float | None,
    opening_price: float | None,
) -> bool:
    if price is None:
        return False

    if condition == "price_above":
        return price >= threshold
    if condition == "price_below":
        return price <= threshold

    if condition in ("percent_change_up", "percent_change_down"):
        if not opening_price:
            return False
        change_percent = (price - opening_price) / opening_price * 100
        if condition == "percent_change_up":
            return change_percent >= threshold
        return change_percent <= -threshold

    return False


def describe_alert(condition: str, threshold: float) -> str:
    is_percent = condition in ("percent_change_up", "percent_change_down")
    value = f"{threshold:g}%" if is_percent else f"${threshold:.2f}"
    return f"{_CONDITION_LABELS[condition]} {value}"


async def get_active_alerts(supabase) -> list[dict]:
    resp = await supabase.table("price_alerts").select("*").eq("is_active", True).execute()
    return resp.data or []


async def get_active_alert_tickers(supabase) -> set[str]:
    resp = (
        await supabase.table("price_alerts")
        .select("stock_ticker")
        .eq("is_active", True)
        .execute()
    )
    return {row["stock_ticker"] for row in (resp.data or [])}


async def claim_alert(supabase, alert_id: int) -> dict | None:
    resp = await (
        supabase.table("price_alerts")
        .update(
            {
                "is_active": False,
                "triggered_at": datetime.now(timezone.utc).isoformat(),
            }
        )
        .eq("id", alert_id)
        .eq("is_active", True)
        .execute()
    )
    data = resp.data or []
    return data[0] if data else None
