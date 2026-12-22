FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /srv

# psycopg2-binary 自带 libpq，无需编译工具链
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

# 契约部署约定：元数据库落在挂载卷 /data 下
ENV DB_PATH=/data/app.db \
    JWT_SECRET="" \
    MAX_ROWS=1000 \
    QUERY_TIMEOUT=30 \
    LLM_TIMEOUT=60
VOLUME ["/data"]

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
