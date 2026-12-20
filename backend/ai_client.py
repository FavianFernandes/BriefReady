
import os
import json
from pathlib import Path

from dotenv import load_dotenv
from groq import Groq

load_dotenv(Path(__file__).with_name(".env"))


def get_client():
    api_key = os.getenv("GROQ_API_KEY")

    if not api_key:
        raise RuntimeError("GROQ_API_KEY is not configured.")

    return Groq(
        api_key=api_key,
        timeout=30.0,
        max_retries=1
    )


def get_model():
    return os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")


if __name__ == "__main__":
    client = get_client()

    response = client.chat.completions.create(
        model=get_model(),
        messages=[
            {
                "role": "system",
                "content": "Return a JSON object containing status set to ready."
            },
            {
                "role": "user",
                "content": "Test the BriefReady AI connection."
            }
        ],
        reasoning_effort="low",
        response_format={
            "type": "json_schema",
            "json_schema": {
                "name": "connection_test",
                "strict": True,
                "schema": {
                    "type": "object",
                    "properties": {
                        "status": {
                            "type": "string",
                            "enum": ["ready"]
                        }
                    },
                    "required": ["status"],
                    "additionalProperties": False
                }
            }
        }
    )

    result = json.loads(response.choices[0].message.content)

    print("Model:", get_model())
    print("AI response:", result)
    print("BriefReady AI connection successful!")
