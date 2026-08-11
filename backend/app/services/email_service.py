import asyncio
from datetime import datetime, timedelta, timezone
from pathlib import Path

import jwt
import resend
from jinja2 import Environment, FileSystemLoader

from app.config import settings
from app.services.portfolio_digest_service import DigestPayload
from app.services.price_alert_service import describe_alert

_TEMPLATE_DIR = Path(__file__).parent.parent / "templates"


def generate_unsubscribe_token(user_id: str) -> str:
    payload = {
        "user_id": user_id,
        "purpose": "unsubscribe",
        "exp": datetime.now(timezone.utc) + timedelta(days=90),
    }
    return jwt.encode(payload, settings.SUPABASE_SECRET_KEY, algorithm="HS256")


def _render_and_send(
    user_email: str, digest: DigestPayload, month_label: str, user_id: str
) -> None:
    env = Environment(
        loader=FileSystemLoader(str(_TEMPLATE_DIR)),
        autoescape=True,
    )
    template = env.get_template("monthly_digest.html")
    unsubscribe_token = generate_unsubscribe_token(user_id)
    html = template.render(
        digest=digest,
        month_label=month_label,
        unsubscribe_token=unsubscribe_token,
    )

    resend.api_key = settings.RESEND_API_KEY
    resend.Emails.send(
        {
            "from": settings.RESEND_FROM_EMAIL,
            "to": [user_email],
            "subject": f"Your Portfolio Summary — {month_label}",
            "html": html,
        }
    )


async def send_monthly_digest(
    user_email: str, digest: DigestPayload, month_label: str, user_id: str
) -> None:
    # Resend SDK is synchronous; run it in a thread to avoid blocking the event loop
    await asyncio.to_thread(_render_and_send, user_email, digest, month_label, user_id)


def _render_price_alert(
    ticker: str, condition: str, threshold: float, current_price: float
) -> str:
    env = Environment(
        loader=FileSystemLoader(str(_TEMPLATE_DIR)),
        autoescape=True,
    )
    template = env.get_template("price_alert.html")
    return template.render(
        ticker=ticker,
        description=describe_alert(condition, threshold),
        current_price=current_price,
    )


def _send_price_alert_sync(
    user_email: str, ticker: str, condition: str, threshold: float, current_price: float
) -> None:
    html = _render_price_alert(ticker, condition, threshold, current_price)
    resend.api_key = settings.RESEND_API_KEY
    resend.Emails.send(
        {
            "from": settings.RESEND_FROM_EMAIL,
            "to": [user_email],
            "subject": f"Price Alert: {ticker} — {describe_alert(condition, threshold)}",
            "html": html,
        }
    )


async def send_price_alert(
    user_email: str, ticker: str, condition: str, threshold: float, current_price: float
) -> None:
    await asyncio.to_thread(
        _send_price_alert_sync, user_email, ticker, condition, threshold, current_price
    )
