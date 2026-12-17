import hashlib
import os
from dotenv import load_dotenv

BASE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ENV_FILE = os.path.join(BASE_DIR, ".env")
if os.path.exists(ENV_FILE):
    load_dotenv(ENV_FILE, override=True)


def _resolve_secret(env_name: str, fallback_tag: str) -> str:
    raw = os.getenv(env_name)
    if raw and raw.strip():
        return raw.strip()
    seed = os.getenv("DATABASE_URL") or BASE_DIR
    return hashlib.sha256(f"{seed}:{fallback_tag}".encode("utf-8")).hexdigest()


JWT_SECRET_KEY = _resolve_secret("JWT_SECRET_KEY", "cmti-newsletter-access-secret")
JWT_REFRESH_SECRET_KEY = _resolve_secret("JWT_REFRESH_SECRET_KEY", "cmti-newsletter-refresh-secret")
JWT_ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256")

ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30"))
REFRESH_TOKEN_EXPIRE_DAYS = int(os.getenv("REFRESH_TOKEN_EXPIRE_DAYS", "7"))

JWT_ISSUER = os.getenv("JWT_ISSUER", "newsletter-backend-api")
JWT_AUDIENCE = os.getenv("JWT_AUDIENCE", "newsletter-app-clients")
