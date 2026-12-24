# The hosted mode only (GARMENT_MODELS=hosted): no GPU, weights or torch.
# Built from ml/, by the garments service in docker-compose.yml.
FROM python:3.14-slim

ENV PYTHONUNBUFFERED=1 GARMENT_MODELS=hosted GARMENT_HOST=0.0.0.0
WORKDIR /app/ml

COPY garment_extraction/requirements-hosted.txt ./
RUN pip install --no-cache-dir -r requirements-hosted.txt
COPY garment_extraction ./garment_extraction
# Shared taxonomy from the repository root; Compose passes it as a named build context.
COPY --from=taxonomy clothing.json /app/taxonomy/clothing.json

USER nobody
EXPOSE 8002
CMD ["python", "-m", "garment_extraction.server"]
