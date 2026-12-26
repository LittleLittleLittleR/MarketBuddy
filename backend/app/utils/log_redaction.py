import logging
import re

_TOKEN_RE = re.compile(r"(token=)[^&\s\"]+")


class RedactTokenFilter(logging.Filter):
    """
    Hides `token=...` query values in log lines.
    Uvicorn logs the full URL of each request and websocket handshake, and
    /ws/prices receives the user's login token in that URL.
    """

    def filter(self, record: logging.LogRecord) -> bool:
        # redact the args, not the final message: uvicorn's access formatter unpacks them
        if isinstance(record.args, tuple):
            record.args = tuple(
                _TOKEN_RE.sub(r"\1[REDACTED]", arg) if isinstance(arg, str) else arg
                for arg in record.args
            )
        return True


def install_token_redaction() -> None:
    # uvicorn.error logs websocket handshakes, uvicorn.access logs HTTP requests
    for name in ("uvicorn.error", "uvicorn.access"):
        logging.getLogger(name).addFilter(RedactTokenFilter())
