from fastapi import Depends, HTTPException, status
from upstash_redis.asyncio import Redis

from app.dependencies.auth import get_current_user
from app.dependencies.redis_client import get_redis


async def _hit(redis: Redis, key: str, limit: int, window_s: int) -> bool:
    count = await redis.incr(key)
    if count == 1:
        await redis.expire(key, window_s)
    return count <= limit


def rate_limit(limit: int, window_s: int, bucket: str):
    async def _dependency(
        redis: Redis = Depends(get_redis),
        current_user=Depends(get_current_user),
    ):
        user_id = (
            current_user.get("sub") if isinstance(current_user, dict) else None
        )
        if not user_id:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token"
            )

        key = f"ratelimit:{bucket}:{user_id}"
        if not await _hit(redis, key, limit, window_s):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Rate limit exceeded. Please try again later.",
            )

    return _dependency
