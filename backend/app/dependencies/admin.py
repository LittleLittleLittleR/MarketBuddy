import hmac

from fastapi import Header, HTTPException, status

from app.config import settings


def require_admin_secret(
    x_admin_secret: str | None = Header(None, alias="X-Admin-Secret"),
) -> None:
    """Rejects the request with 403 unless X-Admin-Secret matches ADMIN_SECRET."""
    # compare bytes: compare_digest raises TypeError on non-ASCII strings
    if not x_admin_secret or not hmac.compare_digest(
        x_admin_secret.encode(), settings.ADMIN_SECRET.encode()
    ):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")
