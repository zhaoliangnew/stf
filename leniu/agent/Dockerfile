FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends adb python3 python3-pip \
 && pip3 install --break-system-packages --no-cache-dir rethinkdb==2.4.10 looseversion && rm -rf /var/lib/apt/lists/*
COPY agent.py products.json /leniu/
COPY arm64-v8a /leniu/arm64-v8a
COPY armeabi-v7a /leniu/armeabi-v7a
CMD ["python3", "-u", "/leniu/agent.py"]
