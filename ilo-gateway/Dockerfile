# iLO 3 (firmware 1.94) only supports TLS 1.0/1.1 with RC4/3DES ciphers, which current OpenSSL
# builds have removed. Ubuntu 16.04 (OpenSSL 1.0.2) still has them, so this tiny bridge accepts plain
# HTTP on the private compose network and forwards the bytes over legacy TLS to the iLO.
FROM ubuntu:16.04
RUN apt-get update -qq && apt-get install -y -qq socat && rm -rf /var/lib/apt/lists/*
ENV ILO_PORT=443
EXPOSE 8080
CMD socat TCP-LISTEN:8080,fork,reuseaddr OPENSSL:${ILO_HOST}:${ILO_PORT},verify=0,method=TLS1,cipher=DES-CBC3-SHA:RC4-SHA
