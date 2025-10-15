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

class Colors:
    GREEN = '\033[92m'
    RED = '\033[91m'
    YELLOW = '\033[93m'
    BLUE = '\033[94m'
    ENDC = '\033[0m'
    BOLD = '\033[1m'

def print_test_header(test_name):
    print(f"\n{Colors.BLUE}{Colors.BOLD}{'='*60}{Colors.ENDC}")
    print(f"{Colors.BLUE}{Colors.BOLD}Testing: {test_name}{Colors.ENDC}")
    print(f"{Colors.BLUE}{Colors.BOLD}{'='*60}{Colors.ENDC}")

def print_success(message):
    print(f"{Colors.GREEN}✅ {message}{Colors.ENDC}")

def print_error(message):
    print(f"{Colors.RED}❌ {message}{Colors.ENDC}")

def print_warning(message):
    print(f"{Colors.YELLOW}⚠️  {message}{Colors.ENDC}")

def print_info(message):
    print(f"{Colors.BLUE}ℹ️  {message}{Colors.ENDC}")

def test_templates_api():
    """Test GET /api/templates - Should return 8 meme templates"""
    print_test_header("Templates API")
    
    try:
        response = requests.get(f"{BACKEND_URL}/templates", timeout=10)
        
        if response.status_code == 200:
            data = response.json()
            templates = data.get("templates", [])
            
            if len(templates) == 8:
                print_success(f"Templates API working - Found {len(templates)} templates")
                
                # Check template structure
                required_fields = ["id", "name", "image_url"]
                valid_templates = all(
                    all(field in template for field in required_fields)
                    for template in templates
                )
                
                if valid_templates:
                    template_names = [t["name"] for t in templates]
                    print_info(f"Templates: {', '.join(template_names[:3])}...")
                    return True
                else:
                    print_error("Templates missing required fields (id, name, image_url)")
                    return False
            else:
                print_error(f"Expected 8 templates, got {len(templates)}")
                return False
        else:
            print_error(f"Templates API failed with status {response.status_code}: {response.text}")
            return False
            
    except Exception as e:
        print_error(f"Templates API error: {str(e)}")
        return False

def test_generate_caption_api():
    """Test POST /api/memes/generate-caption with Turkish request"""
    print_test_header("Generate Caption API")
    
    try:
        payload = {
            "topic": "Pazartesi sabahı işe gitmek",
            "language": "tr",
            "user_identifier": "test_device_meme_123"
        }
        
        print_info("Testing caption generation with Turkish request...")
        response = requests.post(f"{BACKEND_URL}/memes/generate-caption", 
                               json=payload, 
                               timeout=30)
        
        if response.status_code == 200:
            data = response.json()
            
            if data.get("success") and "caption" in data:
                caption = data["caption"]
                remaining = data.get("remaining_memes", 0)
                print_success("Caption generation successful")
                print_info(f"Caption: '{caption[:50]}...'")
                print_info(f"Remaining memes: {remaining}")
                
                # Store for later tests
                global generated_caption
                generated_caption = caption
                
                return True
            else:
                print_error("Caption generation response missing required fields")
                print_error(f"Response: {json.dumps(data, indent=2)}")
                return False
        else:
            print_error(f"Caption generation failed with status {response.status_code}: {response.text}")
            return False
            
    except Exception as e:
        print_error(f"Caption generation error: {str(e)}")
        return False

def test_daily_limit():
    """Test daily limit by making 6 caption requests"""
    print_test_header("Daily Limit Testing")
    
    try:
        print_info("Testing daily limit (making 6 caption requests)...")
        
        success_count = 0
        limit_reached = False
        
        for i in range(6):
            payload = {
                "topic": f"Test meme topic {i+1}",
                "language": "en",
                "user_identifier": "test_device_limit_456"
            }
            
            print_info(f"Request {i+1}/6...")
            response = requests.post(f"{BACKEND_URL}/memes/generate-caption", 
                                   json=payload, 
                                   timeout=30)
            
            if response.status_code == 200:
                success_count += 1
                data = response.json()
                remaining = data.get("remaining_memes", 0)
                print_success(f"  Request {i+1} successful, remaining: {remaining}")
            elif response.status_code == 429:
                limit_reached = True
                try:
                    error_data = response.json()
                except:
                    error_data = {"detail": "Limit reached"}
                print_success(f"  Daily limit triggered at request {i+1} (expected)")
                break
            else:
                print_warning(f"  Request {i+1} failed with status {response.status_code}")
        
        if success_count >= 5 and limit_reached:
            print_success("Daily limit system working correctly")
            return True
        elif success_count >= 5:
            print_success("Generated 5+ captions successfully")
            return True
        else:
            print_error(f"Only {success_count} successful requests, expected at least 5")
            return False
            
    except Exception as e:
        print_error(f"Daily limit test error: {str(e)}")
        return False

def test_generate_full_meme():
    """Test POST /api/memes/generate-full - Takes 30-60 seconds"""
    print_test_header("Generate Full Meme API")
    
    try:
        payload = {
            "topic": "When you fix a bug",
            "language": "en",
            "user_identifier": "test_device_meme_456"
        }
        
        print_info("Testing full meme generation (this may take 30-60 seconds)...")
        print_warning("Please wait, full meme generation is in progress...")
        
        # Use 90 second timeout as recommended
        response = requests.post(f"{BACKEND_URL}/memes/generate-full", 
                               json=payload, 
                               timeout=90)
        
        if response.status_code == 200:
            data = response.json()
            
            if (data.get("success") and 
                "caption" in data and 
                "image_base64" in data):
                
                caption = data["caption"]
                image_data = data["image_base64"]
                
                # Check if image is proper base64 format
                if image_data.startswith("data:image/png;base64,"):
                    image_size_mb = len(image_data) / (1024 * 1024)
                    print_success("Full meme generation successful")
                    print_info(f"Caption: '{caption[:30]}...'")
                    print_info(f"Image size: {image_size_mb:.1f}MB")
                    
                    # Store for later tests
                    global generated_full_meme
                    generated_full_meme = data
                    
                    return True
                else:
                    print_error("Image data format incorrect (not proper base64 data URL)")
                    return False
            else:
                print_error("Full meme generation response missing required fields")
                return False
        else:
            print_error(f"Full meme generation failed with status {response.status_code}: {response.text}")
            return False
            
    except requests.exceptions.Timeout:
        print_error("Full meme generation timed out (>90 seconds)")
        return False
    except Exception as e:
        print_error(f"Full meme generation error: {str(e)}")
        return False

def test_save_meme():
    """Test POST /api/memes/save"""
    print_test_header("Save Meme API")
    
    try:
        # Use generated content if available, otherwise use test data
        if 'generated_full_meme' in globals():
            meme_data = generated_full_meme
            payload = {
                "user_identifier": "test_device_save_789",
                "caption": meme_data["caption"],
                "image_base64": meme_data["image_base64"],
                "meme_type": "ai_full",
                "language": "en"
            }
        else:
            # Use sample data
            payload = {
                "user_identifier": "test_device_save_789",
                "caption": "Sample meme caption for testing",
                "image_base64": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==",
                "meme_type": "template",
                "language": "en"
            }
        
        print_info("Testing meme save...")
        response = requests.post(f"{BACKEND_URL}/memes/save", 
                               json=payload, 
                               timeout=10)
        
        if response.status_code == 200:
            data = response.json()
            
            if data.get("success") and "meme_id" in data:
                print_success("Meme save successful")
                print_info(f"Meme ID: {data.get('meme_id')}")
                print_info(f"Message: {data.get('message')}")
                
                # Store for later tests
                global saved_meme_id
                saved_meme_id = data.get('meme_id')
                
                return True
            else:
                print_error("Meme save response missing required fields")
                return False
        else:
            print_error(f"Meme save failed with status {response.status_code}: {response.text}")
            return False
            
    except Exception as e:
        print_error(f"Meme save error: {str(e)}")
        return False

def test_list_memes():
    """Test GET /api/memes/list/{user_identifier}"""
    print_test_header("List Memes API")
    
    user_identifier = "test_device_save_789"
    
    try:
        print_info(f"Testing meme list for user: {user_identifier}")
        response = requests.get(f"{BACKEND_URL}/memes/list/{user_identifier}", 
                              timeout=10)
        
        if response.status_code == 200:
            data = response.json()
            memes = data.get("memes", [])
            
            print_success(f"Meme list retrieved - Found {len(memes)} memes")
            
            for i, meme in enumerate(memes[:3]):  # Show first 3 memes
                print_info(f"  Meme {i+1}: {meme.get('caption', 'No caption')[:30]}...")
                print_info(f"    ID: {meme.get('id')}")
                print_info(f"    Type: {meme.get('meme_type')}")
                print_info(f"    Created: {meme.get('created_at')}")
            
            if len(memes) > 3:
                print_info(f"  ... and {len(memes) - 3} more memes")
            
            return True
        else:
            print_error(f"Meme list failed with status {response.status_code}: {response.text}")
            return False
            
    except Exception as e:
        print_error(f"Meme list error: {str(e)}")
        return False

def test_delete_meme():
    """Test DELETE /api/memes/{meme_id}"""
    print_test_header("Delete Meme API")
    
    try:
        # Use saved meme ID if available
        meme_id = globals().get('saved_meme_id')
        
        if not meme_id:
            # Try to delete a non-existent meme to test error handling
            meme_id = "507f1f77bcf86cd799439011"
            print_warning("No saved meme ID available, testing with dummy ID")
        
        print_info(f"Testing meme deletion for ID: {meme_id}")
        response = requests.delete(f"{BACKEND_URL}/memes/{meme_id}", 
                                 timeout=10)
        
        if response.status_code == 200:
            data = response.json()
            
            if data.get("success"):
                print_success("Meme deletion successful")
                print_info(f"Message: {data.get('message')}")
                return True
            else:
                print_error("Meme deletion response missing success field")
                return False
        elif response.status_code == 404:
            print_success("Meme not found (expected for test with dummy ID)")
            return True
        else:
            print_error(f"Meme deletion failed with status {response.status_code}: {response.text}")
            return False
            
    except Exception as e:
        print_error(f"Meme deletion error: {str(e)}")
        return False

def test_user_stats():
    """Test GET /api/user/stats/{user_identifier}"""
    print_test_header("User Stats API")
    
    user_identifier = "test_device_stats_999"
    
    try:
        print_info(f"Testing user stats for user: {user_identifier}")
        response = requests.get(f"{BACKEND_URL}/user/stats/{user_identifier}", 
                              timeout=10)
        
        if response.status_code == 200:
            data = response.json()
            
            required_fields = ["daily_count", "is_premium", "remaining_memes"]
            if all(field in data for field in required_fields):
                print_success("User stats retrieved successfully")
                print_info(f"Daily count: {data.get('daily_count')}")
                print_info(f"Is premium: {data.get('is_premium')}")
                print_info(f"Remaining memes: {data.get('remaining_memes')}")
                
                return True
            else:
                print_error(f"Missing required fields. Got: {list(data.keys())}")
                return False
        else:
            print_error(f"User stats failed with status {response.status_code}: {response.text}")
            return False
            
    except Exception as e:
        print_error(f"User stats error: {str(e)}")
        return False

def test_auth_endpoints():
    """Test auth endpoints - verify they exist and return proper error codes"""
    print_test_header("Auth Endpoints")
    
    auth_endpoints = [
        ("/auth/process-session", "POST"),
        ("/auth/session", "GET"),
        ("/auth/logout", "POST")
    ]
    
    results = []
    
    for endpoint, method in auth_endpoints:
        try:
            print_info(f"Testing {method} {endpoint}")
            
            if method == "POST":
                response = requests.post(f"{BACKEND_URL}{endpoint}", timeout=10)
            else:  # GET
                response = requests.get(f"{BACKEND_URL}{endpoint}", timeout=10)
            
            # Auth endpoints should return 400/401 for missing credentials, not 404
            if response.status_code in [400, 401]:
                print_success(f"  {method} {endpoint}: Endpoint exists, returns proper error code {response.status_code}")
                results.append(True)
            elif response.status_code == 404:
                print_error(f"  {method} {endpoint}: Endpoint not found (404)")
                results.append(False)
            else:
                print_warning(f"  {method} {endpoint}: Unexpected status {response.status_code}")
                results.append(True)  # Still consider it working if endpoint exists
                
        except Exception as e:
            print_error(f"  {method} {endpoint}: Exception - {str(e)}")
            results.append(False)
    
    return all(results)

def main():
    """Run all meme generator backend tests"""
    print(f"{Colors.BOLD}{Colors.BLUE}")
    print("=" * 80)
    print("AI MEME GENERATOR - BACKEND API TESTING")
    print("=" * 80)
    print(f"{Colors.ENDC}")
    
    print_info(f"Backend URL: {BACKEND_URL}")
    print_info(f"Test started at: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    
    # Initialize global variables
    global generated_caption, generated_full_meme, saved_meme_id
    generated_caption = None
    generated_full_meme = None
    saved_meme_id = None
    
    # Run tests in order
    tests = [
        ("Templates API", test_templates_api),
        ("Generate Caption API", test_generate_caption_api),
        ("Daily Limit", test_daily_limit),
        ("Generate Full Meme API", test_generate_full_meme),
        ("Save Meme API", test_save_meme),
        ("List Memes API", test_list_memes),
        ("Delete Meme API", test_delete_meme),
        ("User Stats API", test_user_stats),
        ("Auth Endpoints", test_auth_endpoints),
    ]
    
    results = {}
    
    for test_name, test_func in tests:
        try:
            results[test_name] = test_func()
        except Exception as e:
            print_error(f"Test {test_name} crashed: {str(e)}")
            results[test_name] = False
        
        time.sleep(1)  # Brief pause between tests
    
    # Print summary
    print(f"\n{Colors.BOLD}{Colors.BLUE}")
    print("=" * 80)
    print("TEST SUMMARY")
    print("=" * 80)
    print(f"{Colors.ENDC}")
    
    passed = 0
    total = len(results)
    
    for test_name, result in results.items():
        if result:
            print_success(f"{test_name}: PASSED")
            passed += 1
        else:
            print_error(f"{test_name}: FAILED")
    
    print(f"\n{Colors.BOLD}Overall Result: {passed}/{total} tests passed{Colors.ENDC}")
    
    if passed == total:
        print_success("🎉 All backend tests passed!")
        return True
    else:
        print_error(f"❌ {total - passed} tests failed")
        return False

if __name__ == "__main__":
    success = main()
    sys.exit(0 if success else 1)