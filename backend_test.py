#!/usr/bin/env python3
"""
Comprehensive Backend API Testing for Calorie Scanner App
Tests all endpoints with realistic data and proper error handling
"""

import requests
import json
import base64
import time
from datetime import datetime

# Configuration
BASE_URL = "https://revenue-maker-20.preview.emergentagent.com"
API_BASE = f"{BASE_URL}/api"
TEST_USER = "test_device_cal_123"
TIMEOUT = 60  # 60 seconds for GPT-4o-mini vision API

# Test data
TEST_IMAGE_B64 = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAv/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdABmX/9k="

def print_test_header(test_name):
    print(f"\n{'='*60}")
    print(f"🧪 TESTING: {test_name}")
    print(f"{'='*60}")

def print_result(success, message, data=None):
    status = "✅ PASSED" if success else "❌ FAILED"
    print(f"{status}: {message}")
    if data and isinstance(data, dict):
        print(f"   Response: {json.dumps(data, indent=2)}")
    elif data:
        print(f"   Data: {data}")

def test_root_endpoint():
    """Test GET / endpoint - Note: Base URL returns frontend, not API"""
    print_test_header("Root Endpoint")
    
    try:
        # The base URL returns the frontend app, not the API
        # Let's test a simple API endpoint instead to verify backend is running
        response = requests.get(f"{API_BASE}/user/stats/test_health_check", timeout=10)
        
        if response.status_code == 200:
            data = response.json()
            if "daily_scan_count" in data:
                print_result(True, "Backend API is accessible and responding", {"status": "healthy"})
                return True
            else:
                print_result(False, "Backend API response format unexpected", data)
                return False
        else:
            print_result(False, f"Backend API returned {response.status_code}", response.text)
            return False
            
    except Exception as e:
        print_result(False, f"Backend API error: {str(e)}")
        return False

def test_scan_food_api():
    """Test POST /api/scan-food endpoint"""
    print_test_header("Scan Food API")
    
    # Test 1: Valid scan request
    try:
        payload = {
            "image_base64": TEST_IMAGE_B64,
            "user_identifier": TEST_USER,
            "language": "tr"
        }
        
        print("⏳ Testing food scan (may take 20-30 seconds for GPT-4o-mini vision)...")
        response = requests.post(f"{API_BASE}/scan-food", json=payload, timeout=TIMEOUT)
        
        if response.status_code == 200:
            data = response.json()
            required_fields = ["success", "food_name", "calories", "protein", "carbs", "fat", "serving_size", "remaining_scans"]
            
            if all(field in data for field in required_fields):
                print_result(True, f"Food scan successful - {data['food_name']}, {data['calories']} cal", {
                    "food_name": data["food_name"],
                    "calories": data["calories"],
                    "remaining_scans": data["remaining_scans"]
                })
                return True
            else:
                missing = [f for f in required_fields if f not in data]
                print_result(False, f"Food scan missing fields: {missing}", data)
                return False
        else:
            print_result(False, f"Food scan failed with {response.status_code}", response.text)
            return False
            
    except Exception as e:
        print_result(False, f"Food scan error: {str(e)}")
        return False

def test_daily_limit():
    """Test daily scan limit (5 scans for free users)"""
    print_test_header("Daily Scan Limit Test")
    
    try:
        payload = {
            "image_base64": TEST_IMAGE_B64,
            "user_identifier": f"{TEST_USER}_limit_test",
            "language": "en"
        }
        
        successful_scans = 0
        
        # Try to make 6 scans to trigger limit
        for i in range(6):
            print(f"⏳ Scan attempt {i+1}/6...")
            response = requests.post(f"{API_BASE}/scan-food", json=payload, timeout=TIMEOUT)
            
            if response.status_code == 200:
                successful_scans += 1
                data = response.json()
                print(f"   Scan {i+1}: Success, remaining: {data.get('remaining_scans', 'N/A')}")
            elif response.status_code == 429:
                print(f"   Scan {i+1}: Daily limit reached (expected)")
                break
            else:
                print(f"   Scan {i+1}: Error {response.status_code}")
                break
        
        if successful_scans == 5:
            print_result(True, f"Daily limit working correctly - {successful_scans} scans allowed")
            return True
        else:
            print_result(False, f"Daily limit issue - {successful_scans} scans completed")
            return False
            
    except Exception as e:
        print_result(False, f"Daily limit test error: {str(e)}")
        return False

def test_save_meal():
    """Test POST /api/meals/save endpoint"""
    print_test_header("Save Meal API")
    
    try:
        payload = {
            "user_identifier": TEST_USER,
            "food_name": "Tavuk Göğsü",
            "calories": 165,
            "protein": 31,
            "carbs": 0,
            "fat": 3.6,
            "image_base64": TEST_IMAGE_B64,
            "meal_type": "lunch"
        }
        
        response = requests.post(f"{API_BASE}/meals/save", json=payload, timeout=10)
        
        if response.status_code == 200:
            data = response.json()
            if data.get("success") and "meal_id" in data:
                print_result(True, f"Meal saved successfully - ID: {data['meal_id']}", data)
                return data["meal_id"]
            else:
                print_result(False, "Save meal missing success/meal_id", data)
                return None
        else:
            print_result(False, f"Save meal failed with {response.status_code}", response.text)
            return None
            
    except Exception as e:
        print_result(False, f"Save meal error: {str(e)}")
        return None

def test_list_meals():
    """Test GET /api/meals/list/{user_identifier} endpoint"""
    print_test_header("List Meals API")
    
    try:
        response = requests.get(f"{API_BASE}/meals/list/{TEST_USER}", timeout=10)
        
        if response.status_code == 200:
            data = response.json()
            if "meals" in data and isinstance(data["meals"], list):
                meal_count = len(data["meals"])
                print_result(True, f"Meals listed successfully - {meal_count} meals found", {
                    "meal_count": meal_count,
                    "sample_meal": data["meals"][0] if data["meals"] else None
                })
                return True
            else:
                print_result(False, "List meals missing meals array", data)
                return False
        else:
            print_result(False, f"List meals failed with {response.status_code}", response.text)
            return False
            
    except Exception as e:
        print_result(False, f"List meals error: {str(e)}")
        return False

def test_meal_history():
    """Test GET /api/meals/history/{user_identifier} endpoint"""
    print_test_header("Meal History API")
    
    try:
        response = requests.get(f"{API_BASE}/meals/history/{TEST_USER}?days=7", timeout=10)
        
        if response.status_code == 200:
            data = response.json()
            if "history" in data and isinstance(data["history"], list):
                history_count = len(data["history"])
                print_result(True, f"Meal history retrieved - {history_count} days of data", {
                    "days_count": history_count,
                    "sample_day": data["history"][0] if data["history"] else None
                })
                return True
            else:
                print_result(False, "Meal history missing history array", data)
                return False
        else:
            print_result(False, f"Meal history failed with {response.status_code}", response.text)
            return False
            
    except Exception as e:
        print_result(False, f"Meal history error: {str(e)}")
        return False

def test_delete_meal(meal_id):
    """Test DELETE /api/meals/{meal_id} endpoint"""
    print_test_header("Delete Meal API")
    
    if not meal_id:
        print_result(False, "No meal_id provided for deletion test")
        return False
    
    try:
        response = requests.delete(f"{API_BASE}/meals/{meal_id}", timeout=10)
        
        if response.status_code == 200:
            data = response.json()
            if data.get("success"):
                print_result(True, f"Meal deleted successfully - ID: {meal_id}", data)
                return True
            else:
                print_result(False, "Delete meal missing success flag", data)
                return False
        else:
            print_result(False, f"Delete meal failed with {response.status_code}", response.text)
            return False
            
    except Exception as e:
        print_result(False, f"Delete meal error: {str(e)}")
        return False

def test_set_goal():
    """Test POST /api/goals/set endpoint"""
    print_test_header("Set Goal API")
    
    try:
        payload = {
            "user_identifier": TEST_USER,
            "daily_calorie_goal": 2000,
            "goal_type": "maintain"
        }
        
        response = requests.post(f"{API_BASE}/goals/set", json=payload, timeout=10)
        
        if response.status_code == 200:
            data = response.json()
            if data.get("success"):
                print_result(True, "Goal set successfully", data)
                return True
            else:
                print_result(False, "Set goal missing success flag", data)
                return False
        else:
            print_result(False, f"Set goal failed with {response.status_code}", response.text)
            return False
            
    except Exception as e:
        print_result(False, f"Set goal error: {str(e)}")
        return False

def test_get_goal():
    """Test GET /api/goals/{user_identifier} endpoint"""
    print_test_header("Get Goal API")
    
    try:
        response = requests.get(f"{API_BASE}/goals/{TEST_USER}", timeout=10)
        
        if response.status_code == 200:
            data = response.json()
            if "daily_calorie_goal" in data and "goal_type" in data:
                print_result(True, f"Goal retrieved - {data['daily_calorie_goal']} cal, {data['goal_type']}", data)
                return True
            else:
                print_result(False, "Get goal missing required fields", data)
                return False
        else:
            print_result(False, f"Get goal failed with {response.status_code}", response.text)
            return False
            
    except Exception as e:
        print_result(False, f"Get goal error: {str(e)}")
        return False

def test_user_stats():
    """Test GET /api/user/stats/{user_identifier} endpoint"""
    print_test_header("User Stats API")
    
    try:
        response = requests.get(f"{API_BASE}/user/stats/{TEST_USER}", timeout=10)
        
        if response.status_code == 200:
            data = response.json()
            required_fields = ["daily_scan_count", "is_premium", "remaining_scans", "today_calories"]
            
            if all(field in data for field in required_fields):
                print_result(True, f"User stats retrieved - {data['daily_scan_count']} scans, {data['today_calories']} cal today", data)
                return True
            else:
                missing = [f for f in required_fields if f not in data]
                print_result(False, f"User stats missing fields: {missing}", data)
                return False
        else:
            print_result(False, f"User stats failed with {response.status_code}", response.text)
            return False
            
    except Exception as e:
        print_result(False, f"User stats error: {str(e)}")
        return False

def test_auth_endpoints():
    """Test auth endpoints for proper error codes"""
    print_test_header("Auth Endpoints")
    
    results = []
    
    # Test process-session (should require X-Session-ID header)
    try:
        response = requests.post(f"{API_BASE}/auth/process-session", timeout=10)
        if response.status_code == 400:
            print_result(True, "process-session returns 400 without session ID (expected)")
            results.append(True)
        else:
            print_result(False, f"process-session returned {response.status_code}, expected 400")
            results.append(False)
    except Exception as e:
        print_result(False, f"process-session error: {str(e)}")
        results.append(False)
    
    # Test get session (should require cookie)
    try:
        response = requests.get(f"{API_BASE}/auth/session", timeout=10)
        if response.status_code == 401:
            print_result(True, "get session returns 401 without cookie (expected)")
            results.append(True)
        else:
            print_result(False, f"get session returned {response.status_code}, expected 401")
            results.append(False)
    except Exception as e:
        print_result(False, f"get session error: {str(e)}")
        results.append(False)
    
    # Test logout (should work without auth)
    try:
        response = requests.post(f"{API_BASE}/auth/logout", timeout=10)
        if response.status_code == 200:
            data = response.json()
            if data.get("success"):
                print_result(True, "logout works correctly")
                results.append(True)
            else:
                print_result(False, "logout missing success flag", data)
                results.append(False)
        else:
            print_result(False, f"logout returned {response.status_code}")
            results.append(False)
    except Exception as e:
        print_result(False, f"logout error: {str(e)}")
        results.append(False)
    
    return all(results)

def main():
    """Run all backend tests"""
    print("🚀 STARTING COMPREHENSIVE CALORIE SCANNER BACKEND TESTS")
    print(f"📍 Testing against: {BASE_URL}")
    print(f"👤 Test user: {TEST_USER}")
    
    results = {}
    
    # Run all tests
    results["root"] = test_root_endpoint()
    results["scan_food"] = test_scan_food_api()
    results["daily_limit"] = test_daily_limit()
    
    # Save a meal for testing other endpoints
    meal_id = test_save_meal()
    results["save_meal"] = meal_id is not None
    
    results["list_meals"] = test_list_meals()
    results["meal_history"] = test_meal_history()
    results["delete_meal"] = test_delete_meal(meal_id)
    results["set_goal"] = test_set_goal()
    results["get_goal"] = test_get_goal()
    results["user_stats"] = test_user_stats()
    results["auth_endpoints"] = test_auth_endpoints()
    
    # Summary
    print(f"\n{'='*60}")
    print("📊 TEST SUMMARY")
    print(f"{'='*60}")
    
    passed = sum(1 for result in results.values() if result)
    total = len(results)
    
    for test_name, result in results.items():
        status = "✅ PASSED" if result else "❌ FAILED"
        print(f"{status}: {test_name.replace('_', ' ').title()}")
    
    print(f"\n🎯 OVERALL RESULT: {passed}/{total} tests passed")
    
    if passed == total:
        print("🎉 ALL TESTS PASSED! Backend is working correctly.")
    else:
        print(f"⚠️  {total - passed} tests failed. Check logs above for details.")
    
    return passed == total

if __name__ == "__main__":
    main()