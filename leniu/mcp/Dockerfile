FROM python:3.12-slim
RUN pip install --no-cache-dir "mcp>=1.12,<2" "httpx>=0.27,<1"
COPY server.py /app/server.py
ENV PORT=7200 STF_URL=http://stf:7100
CMD ["python", "-u", "/app/server.py"]
