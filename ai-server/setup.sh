#!/bin/bash
# ═══════════════════════════════════════════
# Jaza AI Land Designer — Setup Script
# ═══════════════════════════════════════════

echo "🏗️  Setting up Jaza AI Land Designer..."

cd "$(dirname "$0")"

# 1. Create virtual environment if needed
if [ ! -d "venv" ]; then
    echo "📦 Creating Python virtual environment..."
    python3 -m venv venv
fi

# 2. Install dependencies
echo "📥 Installing dependencies..."
source venv/bin/activate
pip install --upgrade pip
pip install fastapi uvicorn python-multipart trimesh numpy pillow scipy google-genai PyYAML

# 3. Create outputs directory
mkdir -p outputs

# 4. Check for Gemini API key
if [ -z "$GEMINI_API_KEY" ] && [ ! -f ".env" ]; then
    echo ""
    echo "⚠️  No GEMINI_API_KEY found!"
    echo "   The AI brain needs a FREE Google Gemini API key."
    echo ""
    echo "   1. Go to: https://aistudio.google.com/apikey"
    echo "   2. Create a free API key"
    echo "   3. Then either:"
    echo "      export GEMINI_API_KEY=your_key_here"
    echo "      OR create ai-server/.env with: GEMINI_API_KEY=your_key_here"
    echo ""
fi

echo ""
echo "✅ Setup complete!"
echo ""
echo "To start the AI server:"
echo "   cd ai-server"
echo "   source venv/bin/activate"
echo "   python server.py"
echo ""
