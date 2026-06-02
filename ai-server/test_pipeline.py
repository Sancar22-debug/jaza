import requests
import json
import time

URL = "http://localhost:8100/design"

SCENE_CONTEXT = {
    "terrain": [
        {
            "id": "terrain-1",
            "absolute_boundary_points": [[-10, -10], [10, -10], [10, 10], [-10, 10]]
        }
    ]
}

TESTS = [
    "add a modern stone wall around my land",
    "add a realistic wooden fence around my land",
    "add a modern pool to my land",
    "add a garden bench",
    "make my land a beautiful villa yard"
]

print("Running Jaza End-to-End Tests...")

for i, prompt in enumerate(TESTS, 1):
    print(f"\n--- Test {i}: {prompt} ---")
    try:
        response = requests.post(URL, json={"prompt": prompt, "scene_context": SCENE_CONTEXT}, timeout=300)
        print(f"Status: {response.status_code}")
        if response.status_code == 200:
            data = response.json()
            # print json compactly
            print(json.dumps(data, indent=2))
        else:
            print(response.text)
    except Exception as e:
        print(f"Error: {e}")
