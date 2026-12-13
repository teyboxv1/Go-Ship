# Local CI only: the same database as GitHub's postgres jobs (postgres:16 + pgTAP from apt).
FROM postgres:16
RUN apt-get update -qq && apt-get install -y -qq postgresql-16-pgtap && rm -rf /var/lib/apt/lists/*
