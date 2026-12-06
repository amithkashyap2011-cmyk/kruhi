from fastapi import FastAPI

app = FastAPI(
    title="Krushik AI Assistant",
    version="0.1.0",
    description="Local agricultural AI service"
)

@app.get("/health")
def health():
    return {
        "application": "Krushik AI",
        "service": "AI Assistant",
        "status": "healthy"
    }
