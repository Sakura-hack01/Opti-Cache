#!/bin/bash

echo "🚀 Starting Opti-Cache System"
echo "=============================="
echo ""

# Check if Docker is running
if ! docker info > /dev/null 2>&1; then
    echo "❌ Docker is not running. Please start Docker Desktop first."
    exit 1
fi

echo "✅ Docker is running"
echo ""

# Start services
echo "📦 Starting services with Docker Compose..."
docker-compose up -d

echo ""
echo "⏳ Waiting for services to be ready..."
sleep 10

# Check services
echo ""
echo "🔍 Checking service health..."
echo ""

# Check Node.js API
echo -n "  API Server: "
if curl -s http://localhost:3000/health > /dev/null; then
    echo "✅ Running"
else
    echo "❌ Not responding"
fi

# Check ML Engine
echo -n "  ML Engine:  "
if curl -s http://localhost:8000/health > /dev/null; then
    echo "✅ Running"
else
    echo "❌ Not responding"
fi

echo ""
echo "=============================="
echo "✅ Opti-Cache is ready!"
echo ""
echo "Available endpoints:"
echo "  • API Server:   http://localhost:3000"
echo "  • ML Engine:    http://localhost:8000"
echo "  • API Stats:    http://localhost:3000/api/stats"
echo "  • Health Check: http://localhost:3000/health"
echo ""
echo "To run the latency test:"
echo "  python3 tests/latency_test.py"
echo ""
echo "To view logs:"
echo "  docker-compose logs -f"
echo ""
echo "To stop services:"
echo "  docker-compose stop"
echo ""
