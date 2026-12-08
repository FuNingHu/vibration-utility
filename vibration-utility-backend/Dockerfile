FROM python:3.11-alpine

COPY src src/

EXPOSE 12345 12346

ENTRYPOINT ["python3", "-u", "src/xmlrpc_server.py", "--ip", "0.0.0.0", "--port", "12345"]
