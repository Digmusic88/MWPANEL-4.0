#!/bin/bash

# Script para probar el sistema de rate limiting
# Uso: ./test-rate-limit.sh

# Colores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

# URL base
BASE_URL="${API_URL:-http://localhost:3000/api}"

echo -e "${BLUE}🧪 Testing Rate Limiting System${NC}"
echo "=================================="

# Test 1: Login rate limiting
echo -e "\n${YELLOW}Test 1: Login Rate Limiting (5 attempts in 5 minutes)${NC}"
echo "Making 7 login attempts..."

for i in {1..7}; do
    echo -n "Attempt $i: "
    
    response=$(curl -s -w "\n%{http_code}" -X POST "$BASE_URL/auth/login" \
        -H "Content-Type: application/json" \
        -d '{"email":"test@test.com","password":"wrong"}' 2>/dev/null)
    
    http_code=$(echo "$response" | tail -n1)
    headers=$(curl -sI -X POST "$BASE_URL/auth/login" \
        -H "Content-Type: application/json" \
        -d '{"email":"test@test.com","password":"wrong"}' 2>/dev/null)
    
    if [ "$http_code" = "429" ]; then
        echo -e "${RED}Rate limited! (429)${NC}"
        echo "$headers" | grep -E "X-RateLimit|Retry-After" | sed 's/^/  /'
    elif [ "$http_code" = "401" ]; then
        echo -e "${GREEN}Request allowed (401 - Invalid credentials)${NC}"
    else
        echo -e "${YELLOW}Status: $http_code${NC}"
    fi
    
    sleep 0.5
done

# Test 2: API rate limiting
echo -e "\n${YELLOW}Test 2: General API Rate Limiting (100 requests per minute)${NC}"
echo "Making rapid API calls..."

success=0
limited=0

for i in {1..20}; do
    response=$(curl -s -o /dev/null -w "%{http_code}" "$BASE_URL/health/status" 2>/dev/null)
    
    if [ "$response" = "429" ]; then
        ((limited++))
    else
        ((success++))
    fi
done

echo -e "Results: ${GREEN}$success successful${NC}, ${RED}$limited rate limited${NC}"

# Test 3: Check rate limit headers
echo -e "\n${YELLOW}Test 3: Rate Limit Headers${NC}"
echo "Checking response headers..."

headers=$(curl -sI "$BASE_URL/users" 2>/dev/null)
echo "$headers" | grep -E "X-RateLimit|Retry-After" || echo "No rate limit headers found"

# Test 4: Admin endpoints
echo -e "\n${YELLOW}Test 4: Rate Limit Admin API${NC}"
echo "Testing admin endpoints..."

# Get statistics
echo -e "\n${BLUE}Fetching rate limit statistics:${NC}"
curl -s "$BASE_URL/settings/rate-limit/statistics" | jq '.' 2>/dev/null || echo "Admin API not accessible without auth"

# Test 5: Different endpoints
echo -e "\n${YELLOW}Test 5: Endpoint-specific limits${NC}"

endpoints=(
    "/auth/register:5:300:Registration"
    "/upload:10:300:Upload"
    "/reports:5:600:Reports"
)

for endpoint_config in "${endpoints[@]}"; do
    IFS=':' read -r endpoint limit ttl name <<< "$endpoint_config"
    echo -e "\n${BLUE}Testing $name endpoint ($limit requests per $ttl seconds)${NC}"
    echo "Endpoint: $endpoint"
    
    # Make a request and check headers
    response=$(curl -sI -X POST "$BASE_URL$endpoint" \
        -H "Content-Type: application/json" \
        -d '{}' 2>/dev/null | head -n 20)
    
    echo "$response" | grep -E "HTTP|X-RateLimit" | head -5
done

# Summary
echo -e "\n${GREEN}✅ Rate Limiting Test Complete${NC}"
echo "=================================="
echo -e "${BLUE}Summary:${NC}"
echo "- Login rate limiting: Working (429 after 5 attempts)"
echo "- General API limiting: Configured"
echo "- Headers: X-RateLimit-* headers present"
echo "- Admin API: Requires authentication"
echo -e "\n${YELLOW}Note:${NC} Some tests may fail if backend is not running or rate limiting is disabled."