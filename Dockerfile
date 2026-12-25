FROM python:3.14-slim
WORKDIR /app
COPY pyproject.toml README.md LICENSE ./
COPY sohrab sohrab
RUN pip install --no-cache-dir . && useradd --create-home sohrab && mkdir /data && chown sohrab /data
USER sohrab
ENV SOHRAB_HOME=/data PYTHONUNBUFFERED=1
VOLUME /data
EXPOSE 8717
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8717/healthz')"
CMD ["sohrab", "serve"]
