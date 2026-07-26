from app.utils.time_utils import sg_time_now, get_time_to_6am
from brightdata import BrightDataClient
from typing import List
from openai import AsyncOpenAI
import httpx
import json
from upstash_redis.asyncio import Redis
from loguru import logger

from app.repositories.summary_repo import SummaryRepository
from app.config import settings
from app.schemas.scraping import NewsArticle
from app.services.tts_service import generate_audio
from app.services.video_builder import build_video
from app.dependencies.s3_client import upload_bytes

headers = {
    "Authorization": f"Bearer {settings.BRIGHTDATA_API_TOKEN}",
    "Content-Type": "application/json",
}


class StockAnalysisService:
    def __init__(
        self,
        redis_client: Redis,
        summary_repository: SummaryRepository,
    ):
        self.bd_client = BrightDataClient(token=settings.BRIGHTDATA_API_TOKEN)
        self.ai_client = AsyncOpenAI(api_key=settings.OPENAI_API_KEY)
        self.redis_client = redis_client
        self.summary_repository = (
            summary_repository  # for data access on supabase summaries table
        )

    async def fetch_news_links(self, ticker: str) -> List[NewsArticle]:
        max_retries = 3
        for i in range(max_retries):
            logger.debug(f"Retries for {ticker}: {i+1}/3")
            try:
                restricted_query = f"{ticker}+stock+news"

                # tbm=nws: news tab | tbs=qdr:d: Past 24 hours
                search_url = f"https://www.google.com/search?q={restricted_query}&tbm=nws&tbs=qdr:d"

                data = {
                    "url": search_url,
                    "format": "json",
                    "data_format": "parsed",
                    "zone": settings.BRIGHTDATA_SERP_ZONE,
                }

                async with httpx.AsyncClient(timeout=60) as client:
                    response = await client.post(
                        "https://api.brightdata.com/request", json=data, headers=headers
                    )

                if not response.text:
                    logger.warning(
                        f"[BRIGHTDATA] Empty body for {ticker} — status={response.status_code} "
                        f"err={response.headers.get('x-brd-err-code')} "
                        f"msg={response.headers.get('x-brd-err-msg')}"
                    )
                    continue

                res_json = response.json()

                parsed = res_json.get("body", res_json)
                if isinstance(parsed, str):
                    parsed = json.loads(parsed) if parsed.strip() else {}

                news_results = parsed.get("news", [])

                # fallback if got nothing
                if not news_results:
                    news_results = parsed.get("organic", [])

                # check if got result again, if dh then return empty list
                if not news_results:
                    logger.warning(
                        f"No news found for {ticker} — keys={list(parsed.keys())}"
                    )
                    return []

                articles = []
                for item in news_results:
                    age = str(item.get("date", "")).lower()
                    if age and not any(u in age for u in ("minute", "hour", "now")):
                        continue

                    article = NewsArticle(
                        title=item.get("title", "Untitled"),
                        url=item.get("link", ""),
                        snippet=item.get("description", item.get("snippet", "")),
                    )

                    if article.url:
                        articles.append(article)

                logger.success(
                    f"Successfully fetched {len(articles)} links for {ticker}"
                )
                return articles
            except Exception as e:
                # raise RuntimeError(f"Failed to fetch news for {ticker}: {e}") from e
                logger.exception(
                    f"Error occured while fetching news for {ticker}: {e}\n\nRetrying...(Attempt {i+1}/3)"
                )

        logger.warning(
            "[STOCK_ANALYSIS:FETCH_NEWS_LINKS] Unable to fetch news for {ticker}"
        )
        return []

    async def scrape_and_summarise(self, ticker: str, context: str):
        prompt = (
            f"You are a professional stock analyst doing deep research into the price "
            f"movement and news of {ticker}. Write a factual summary covering ALL the key "
            f"points of what happened. Verify the data before including it.\n\n"
            f"Write the summary directly as a series of factual statements about the "
            f"events themselves. Do NOT frame or introduce the summary, and do NOT refer "
            f"to your sources or timeframe. Never use phrases such as 'based on the "
            f"snippets', 'based on the context', 'according to the news', 'the article "
            f"discusses', 'in the last 24 hours', 'recently', or anything similar. Do not "
            f"mention snippets, articles, context, sources, or time windows at all — just "
            f"state what happened."
        )

        response = await self.ai_client.chat.completions.create(
            model="gpt-4o",
            messages=[
                {"role": "system", "content": prompt},
                {
                    "role": "user",
                    "content": f"Source material for {ticker}:\n\n{context}",
                },
            ],
        )

        ai_text = response.choices[0].message.content
        if ai_text is None:
            ai_text = ""
        try:
            await self.save_daily_summary(ticker=ticker, summary_text=ai_text)
        except Exception as e:
            logger.exception(f"Failed to save daily summary for {ticker}: {e}")

        return ai_text

    async def save_daily_summary(self, ticker: str, summary_text: str):
        ticker_upper = ticker.upper()

        if self.redis_client:
            cache_key = f"stock:{ticker_upper}:summary:daily"
            try:
                await self.redis_client.set(cache_key, summary_text, ex=86400)
            except Exception as e:
                logger.exception(
                    f"[STOCK_ANALYSIS:SAVE_DAILY_SUMMARY] Failed to insert daily summary into Redis for {ticker}: {e}"
                )

        if self.summary_repository:
            try:
                await self.summary_repository.upsert_summary(
                    ticker=ticker, summary_text=summary_text
                )
            except Exception as e:
                logger.exception(
                    f"[STOCK_ANALYSIS:SAVE_DAILY_SUMMARY] Failed to upsert daily summary into Supabase for {ticker}: {e}"
                )

    async def generate_tts_script(self, ticker: str, context: str) -> str:
        """Short ~50 word script optimised for spoken TTS audio."""
        response = await self.ai_client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[
                {
                    "role": "system",
                    "content": (
                        f"You are a stock market news reporter. Write a 50 to 100 word spoken script "
                        f"for a 20-second daily recap video about {ticker} given the news and context"
                        "provided. DO NOT make it too generic, add some details and numbers from given news"
                        "Plain conversational English only. Do not mention anything about the prompt"
                        "No bullet points, no markdown, no symbols. "
                        "Write exactly as it will be spoken aloud."
                    ),
                },
                {
                    "role": "user",
                    "content": f"Today's news for {ticker}:\n{context}",
                },
            ],
        )
        return response.choices[0].message.content or ""

    async def generate_daily_video(
        self, ticker: str, context: str, prefetched: dict | None = None
    ):
        """Script → TTS audio → video → S3 → Redis key."""
        ticker_upper = ticker.upper()
        try:
            # generate short tts script
            script = await self.generate_tts_script(ticker_upper, context)
            if not script:
                logger.warning(f"[VIDEO] Empty script for {ticker_upper}, skipping")
                return

            logger.debug(f"TTS Script for ${ticker_upper} video: {script}")

            audio_bytes = await generate_audio(script)

            video_bytes = await build_video(
                ticker_upper, audio_bytes, prefetched=prefetched
            )

            # upload to S3
            date = sg_time_now().strftime("%Y-%m-%d")
            s3_key = f"daily/{ticker_upper}/{date}.mp4"
            await upload_bytes(video_bytes, s3_key, "video/mp4")

            ttl = int(get_time_to_6am())
            # store S3 key in Redis to generate presigned urls
            try:
                await self.redis_client.set(
                    f"stock:{ticker_upper}:video:daily",
                    s3_key,
                    ex=ttl,  # expires after 24h
                )
            except Exception as e:
                logger.exception(f"Error occured while setting stock video key: {e}")

            logger.success(f"[VIDEO] Done for {ticker_upper} → {s3_key}")

        except Exception as e:
            logger.exception(f"[VIDEO] Failed for {ticker_upper}: {e}")
