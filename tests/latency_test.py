#!/usr/bin/env python3
"""
Latency Test: Compare normal cache vs Opti-Cache performance
This script simulates user behavior and measures cache hit rates
"""

import requests
import time
import random
from datetime import datetime
import statistics


class LatencyTester:
    def __init__(self, base_url="http://localhost:3000"):
        self.base_url = base_url
        self.user_id = f"test_user_{random.randint(1000, 9999)}"
        self.session_id = f"session_{int(time.time())}"
        
    def make_request(self, material_id):
        """Make a request and measure response time"""
        headers = {
            'x-user-id': self.user_id,
            'x-session-id': self.session_id
        }
        
        start = time.time()
        response = requests.get(
            f"{self.base_url}/api/materials/{material_id}",
            headers=headers
        )
        latency = (time.time() - start) * 1000  # Convert to ms
        
        data = response.json()
        cache_hit = data.get('source') == 'cache'
        
        return {
            'latency': latency,
            'cache_hit': cache_hit,
            'status': response.status_code
        }
    
    def simulate_user_pattern(self, materials, num_requests=50):
        """
        Simulate realistic user behavior:
        - Users tend to revisit recent items
        - Some items are more popular than others
        """
        results = []
        recent_items = []
        
        for i in range(num_requests):
            # 60% chance to access recent item, 40% chance for new item
            if random.random() < 0.6 and recent_items:
                material_id = random.choice(recent_items[-5:])  # Choose from last 5
            else:
                material_id = random.choice(materials)
                if material_id not in recent_items:
                    recent_items.append(material_id)
            
            result = self.make_request(material_id)
            results.append(result)
            
            # Small delay between requests (100-500ms)
            time.sleep(random.uniform(0.1, 0.5))
            
            if (i + 1) % 10 == 0:
                print(f"  Progress: {i + 1}/{num_requests} requests completed")
        
        return results
    
    def analyze_results(self, results):
        """Analyze test results and calculate metrics"""
        total_requests = len(results)
        cache_hits = sum(1 for r in results if r['cache_hit'])
        cache_misses = total_requests - cache_hits
        
        latencies = [r['latency'] for r in results]
        hit_latencies = [r['latency'] for r in results if r['cache_hit']]
        miss_latencies = [r['latency'] for r in results if not r['cache_hit']]
        
        metrics = {
            'total_requests': total_requests,
            'cache_hits': cache_hits,
            'cache_misses': cache_misses,
            'hit_rate': (cache_hits / total_requests * 100) if total_requests > 0 else 0,
            'avg_latency': statistics.mean(latencies),
            'median_latency': statistics.median(latencies),
            'avg_hit_latency': statistics.mean(hit_latencies) if hit_latencies else 0,
            'avg_miss_latency': statistics.mean(miss_latencies) if miss_latencies else 0,
        }
        
        return metrics
    
    def print_results(self, metrics, test_name):
        """Pretty print test results"""
        print(f"\n{'='*60}")
        print(f"  {test_name}")
        print(f"{'='*60}")
        print(f"  Total Requests:     {metrics['total_requests']}")
        print(f"  Cache Hits:         {metrics['cache_hits']}")
        print(f"  Cache Misses:       {metrics['cache_misses']}")
        print(f"  Hit Rate:           {metrics['hit_rate']:.2f}%")
        print(f"  Avg Latency:        {metrics['avg_latency']:.2f}ms")
        print(f"  Median Latency:     {metrics['median_latency']:.2f}ms")
        print(f"  Avg Hit Latency:    {metrics['avg_hit_latency']:.2f}ms")
        print(f"  Avg Miss Latency:   {metrics['avg_miss_latency']:.2f}ms")
        print(f"{'='*60}\n")


def seed_database(base_url, num_materials=20):
    """Create test materials in the database"""
    print("🌱 Seeding database with test materials...")
    
    categories = ['Electronics', 'Construction', 'Office', 'Industrial']
    materials = []
    
    for i in range(num_materials):
        material = {
            'name': f'Material {i+1}',
            'category': random.choice(categories),
            'description': f'Test material for Opti-Cache demo',
            'price': round(random.uniform(10, 1000), 2),
            'stockLevel': random.randint(0, 100)
        }
        
        response = requests.post(f"{base_url}/api/materials", json=material)
        if response.status_code == 201:
            material_id = response.json()['data']['_id']
            materials.append(material_id)
    
    print(f"✅ Created {len(materials)} test materials")
    return materials


def main():
    base_url = "http://localhost:3000"
    
    print("\n🚀 Opti-Cache Latency Test")
    print("="*60)
    
    # Check if API is running
    try:
        response = requests.get(f"{base_url}/health")
        if response.status_code != 200:
            print("❌ API is not responding. Please start the services first.")
            return
    except requests.exceptions.ConnectionError:
        print("❌ Cannot connect to API. Please start the services with:")
        print("   docker-compose up -d")
        return
    
    # Seed database
    materials = seed_database(base_url, num_materials=20)
    
    if not materials:
        print("❌ Failed to seed database")
        return
    
    # Wait a moment for services to stabilize
    print("\n⏳ Waiting for services to stabilize...")
    time.sleep(3)
    
    # Test 1: Initial run (cold cache)
    print("\n📊 Test 1: Cold Cache Performance")
    print("-" * 60)
    tester1 = LatencyTester(base_url)
    results1 = tester1.simulate_user_pattern(materials, num_requests=30)
    metrics1 = tester1.analyze_results(results1)
    tester1.print_results(metrics1, "Cold Cache Results")
    
    # Test 2: Warm cache with predictions
    print("\n📊 Test 2: Warm Cache with Opti-Cache Predictions")
    print("-" * 60)
    print("  (Giving the ML engine time to learn patterns...)")
    time.sleep(2)
    
    tester2 = LatencyTester(base_url)
    results2 = tester2.simulate_user_pattern(materials, num_requests=50)
    metrics2 = tester2.analyze_results(results2)
    tester2.print_results(metrics2, "Opti-Cache Results")
    
    # Comparison
    print("\n📈 Performance Improvement")
    print("="*60)
    hit_rate_improvement = metrics2['hit_rate'] - metrics1['hit_rate']
    latency_improvement = ((metrics1['avg_latency'] - metrics2['avg_latency']) / 
                          metrics1['avg_latency'] * 100)
    
    print(f"  Hit Rate Improvement:    {hit_rate_improvement:+.2f}%")
    print(f"  Latency Improvement:     {latency_improvement:+.2f}%")
    print(f"  Miss Reduction:          {metrics1['cache_misses'] - metrics2['cache_misses']} fewer misses")
    print("="*60)
    
    # Get overall stats
    print("\n📊 Overall System Stats")
    print("-" * 60)
    try:
        stats_response = requests.get(f"{base_url}/api/stats")
        if stats_response.status_code == 200:
            stats = stats_response.json()['stats']
            print(f"  Total Requests:      {stats['totalRequests']}")
            print(f"  Cache Hits:          {stats['cacheHits']}")
            print(f"  Cache Misses:        {stats['cacheMisses']}")
            print(f"  Overall Hit Rate:    {stats['hitRate']}")
            print(f"  Avg Response Time:   {stats['avgResponseTime']}")
    except:
        pass
    
    print("\n✅ Test completed successfully!\n")


if __name__ == "__main__":
    main()
