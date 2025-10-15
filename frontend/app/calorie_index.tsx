import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
  Image,
  Dimensions,
  Platform,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { Camera } from 'expo-camera';

const { width } = Dimensions.get('window');
const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || 'http://localhost:8001';

interface Meal {
  id: string;
  food_name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  image_base64: string;
  meal_type: string;
  date: string;
}

const COLORS = {
  primary: '#10B981',
  secondary: '#3B82F6',
  background: '#0F172A',
  cardBg: '#1E293B',
  text: '#F1F5F9',
  textSecondary: '#94A3B8',
  success: '#10B981',
  error: '#EF4444',
  warning: '#F59E0B',
};

export default function App() {
  const [userIdentifier, setUserIdentifier] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'home' | 'history' | 'stats' | 'premium'>('home');
  const [language, setLanguage] = useState<'tr' | 'en'>('tr');
  const [loading, setLoading] = useState<boolean>(false);
  const [scanResult, setScanResult] = useState<any>(null);
  const [scannedImage, setScannedImage] = useState<string>('');
  const [todayMeals, setTodayMeals] = useState<Meal[]>([]);
  const [userStats, setUserStats] = useState<any>(null);
  const [dailyGoal, setDailyGoal] = useState<number>(2000);
  const [showLogin, setShowLogin] = useState<boolean>(true);

  useEffect(() => {
    initializeApp();
  }, []);

  useEffect(() => {
    if (userIdentifier) {
      loadUserStats();
      if (activeTab === 'home') {
        loadTodayMeals();
      }
    }
  }, [activeTab, userIdentifier]);

  const initializeApp = async () => {
    try {
      let id = await AsyncStorage.getItem('device_id');
      if (!id) {
        id = `device_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        await AsyncStorage.setItem('device_id', id);
      }
      setUserIdentifier(id);
      
      const guestMode = await AsyncStorage.getItem('guest_mode_calorie');
      if (guestMode === 'true') {
        setShowLogin(false);
      }
    } catch (error) {
      console.error('Init error:', error);
    }
  };

  const loadUserStats = async () => {
    try {
      const response = await fetch(`${BACKEND_URL}/api/user/stats/${userIdentifier}`);
      const data = await response.json();
      setUserStats(data);
    } catch (error) {
      console.error('Error loading stats:', error);
    }
  };

  const loadTodayMeals = async () => {
    try {
      const response = await fetch(`${BACKEND_URL}/api/meals/list/${userIdentifier}`);
      const data = await response.json();
      setTodayMeals(data.meals || []);
    } catch (error) {
      console.error('Error loading meals:', error);
    }
  };

  const handleTakePhoto = async () => {
    try {
      const { status } = await Camera.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          language === 'tr' ? 'İzin Gerekli' : 'Permission Required',
          language === 'tr' ? 'Kamera erişimi gerekli' : 'Camera access required'
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.8,
        base64: true,
      });

      if (!result.canceled && result.assets[0].base64) {
        await scanFood(result.assets[0].base64);
      }
    } catch (error) {
      console.error('Camera error:', error);
      Alert.alert('Error', 'Failed to take photo');
    }
  };

  const handlePickImage = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          language === 'tr' ? 'İzin Gerekli' : 'Permission Required',
          language === 'tr' ? 'Galeri erişimi gerekli' : 'Gallery access required'
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.8,
        base64: true,
      });

      if (!result.canceled && result.assets[0].base64) {
        await scanFood(result.assets[0].base64);
      }
    } catch (error) {
      console.error('Picker error:', error);
      Alert.alert('Error', 'Failed to pick image');
    }
  };

  const scanFood = async (base64Image: string) => {
    setLoading(true);
    setScanResult(null);
    setScannedImage(`data:image/jpeg;base64,${base64Image}`);

    try {
      const response = await fetch(`${BACKEND_URL}/api/scan-food`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image_base64: `data:image/jpeg;base64,${base64Image}`,
          user_identifier: userIdentifier,
          language,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || 'Scan failed');
      }

      setScanResult(data);
      await loadUserStats();
    } catch (error: any) {
      Alert.alert(
        language === 'tr' ? 'Hata' : 'Error',
        error.message || 'Scan failed'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSaveMeal = async (mealType: string) => {
    if (!scanResult) return;

    try {
      const response = await fetch(`${BACKEND_URL}/api/meals/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_identifier: userIdentifier,
          food_name: scanResult.food_name,
          calories: scanResult.calories,
          protein: scanResult.protein,
          carbs: scanResult.carbs,
          fat: scanResult.fat,
          image_base64: scannedImage,
          meal_type: mealType,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || 'Save failed');
      }

      Alert.alert(
        language === 'tr' ? 'Başarılı!' : 'Success!',
        language === 'tr' ? 'Yemek kaydedildi!' : 'Meal saved!'
      );

      setScanResult(null);
      setScannedImage('');
      await loadTodayMeals();
      await loadUserStats();
    } catch (error: any) {
      Alert.alert(
        language === 'tr' ? 'Hata' : 'Error',
        error.message || 'Save failed'
      );
    }
  };

  const renderLogin = () => (
    <View style={styles.loginContainer}>
      <View style={styles.loginContent}>
        <Text style={styles.loginLogo}>🍽️</Text>
        <Text style={styles.loginTitle}>Calorie Scanner</Text>
        <Text style={styles.loginSubtitle}>
          {language === 'tr' 
            ? 'Yemeğin fotoğrafını çek, kaloriyi öğren!'
            : 'Snap a photo, know the calories!'}
        </Text>

        <View style={styles.loginFeatures}>
          <Text style={styles.loginFeature}>📸 {language === 'tr' ? 'Fotoğraftan analiz' : 'Photo analysis'}</Text>
          <Text style={styles.loginFeature}>🍔 {language === 'tr' ? 'Kalori + besin değerleri' : 'Calories + nutrition'}</Text>
          <Text style={styles.loginFeature}>📊 {language === 'tr' ? 'Günlük takip' : 'Daily tracking'}</Text>
        </View>

        <TouchableOpacity
          style={styles.googleLoginButton}
          onPress={() => Alert.alert(
            'Google Login',
            language === 'tr'
              ? 'Google OAuth hazır! Production\'da aktif olacak.'
              : 'Google OAuth ready! Will be active in production.'
          )}
        >
          <Text style={styles.googleLoginText}>
            {language === 'tr' ? '🔐 Google ile Giriş Yap' : '🔐 Sign in with Google'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.guestButton}
          onPress={async () => {
            await AsyncStorage.setItem('guest_mode_calorie', 'true');
            setShowLogin(false);
          }}
        >
          <Text style={styles.guestButtonText}>
            {language === 'tr' ? 'Misafir Olarak Devam Et (5 tarama/gün)' : 'Continue as Guest (5 scans/day)'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={() => setLanguage(language === 'tr' ? 'en' : 'tr')}>
          <Text style={styles.langSwitcher}>
            {language === 'tr' ? '🇺🇸 English' : '🇹🇷 Türkçe'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderHome = () => {
    const totalCalories = todayMeals.reduce((sum, meal) => sum + meal.calories, 0);
    const remaining = dailyGoal - totalCalories;

    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Calorie Scanner</Text>
          <TouchableOpacity onPress={() => setLanguage(language === 'tr' ? 'en' : 'tr')}>
            <Text style={styles.langToggle}>{language === 'tr' ? '🇺🇸' : '🇹🇷'}</Text>
          </TouchableOpacity>
        </View>

        {userStats && (
          <View style={styles.statsCard}>
            <Text style={styles.statsTitle}>
              {language === 'tr' ? 'Bugün' : 'Today'}
            </Text>
            <Text style={styles.caloriesText}>{totalCalories} / {dailyGoal} kcal</Text>
            <View style={styles.progressBar}>
              <View style={[styles.progressFill, { width: `${Math.min((totalCalories / dailyGoal) * 100, 100)}%` }]} />
            </View>
            <Text style={styles.remainingText}>
              {remaining > 0 
                ? `${remaining} kcal ${language === 'tr' ? 'kaldı' : 'remaining'}`
                : `${Math.abs(remaining)} kcal ${language === 'tr' ? 'fazla' : 'over'}`
              }
            </Text>
            <Text style={styles.scanCountText}>
              {userStats.is_premium 
                ? (language === 'tr' ? '✨ Premium Üye' : '✨ Premium Member')
                : `🎯 ${language === 'tr' ? 'Kalan tarama' : 'Scans left'}: ${userStats.remaining_scans}`
              }
            </Text>
          </View>
        )}

        {/* AdMob Banner */}
        <View style={styles.adBanner}>
          <Text style={styles.adText}>📢 AdMob Banner (320x50)</Text>
        </View>

        {!scanResult ? (
          <View style={styles.scanButtons}>
            <TouchableOpacity style={styles.cameraButton} onPress={handleTakePhoto}>
              <Text style={styles.buttonIcon}>📸</Text>
              <Text style={styles.buttonText}>
                {language === 'tr' ? 'Fotoğraf Çek' : 'Take Photo'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.galleryButton} onPress={handlePickImage}>
              <Text style={styles.buttonIcon}>🖼️</Text>
              <Text style={styles.buttonText}>
                {language === 'tr' ? 'Galeriden Seç' : 'Pick from Gallery'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {loading && (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={styles.loadingText}>
              {language === 'tr' ? 'Analiz ediliyor...' : 'Analyzing...'}
            </Text>
          </View>
        )}

        {scanResult && (
          <View style={styles.resultCard}>
            {scannedImage && (
              <Image source={{ uri: scannedImage }} style={styles.scannedImage} resizeMode="cover" />
            )}
            
            <Text style={styles.foodName}>{scanResult.food_name}</Text>
            
            <View style={styles.nutritionGrid}>
              <View style={styles.nutritionItem}>
                <Text style={styles.nutritionValue}>{scanResult.calories}</Text>
                <Text style={styles.nutritionLabel}>kcal</Text>
              </View>
              <View style={styles.nutritionItem}>
                <Text style={styles.nutritionValue}>{scanResult.protein}g</Text>
                <Text style={styles.nutritionLabel}>{language === 'tr' ? 'Protein' : 'Protein'}</Text>
              </View>
              <View style={styles.nutritionItem}>
                <Text style={styles.nutritionValue}>{scanResult.carbs}g</Text>
                <Text style={styles.nutritionLabel}>{language === 'tr' ? 'Karb' : 'Carbs'}</Text>
              </View>
              <View style={styles.nutritionItem}>
                <Text style={styles.nutritionValue}>{scanResult.fat}g</Text>
                <Text style={styles.nutritionLabel}>{language === 'tr' ? 'Yağ' : 'Fat'}</Text>
              </View>
            </View>

            <Text style={styles.saveLabel}>
              {language === 'tr' ? 'Öğün Türü Seç:' : 'Select Meal Type:'}
            </Text>
            
            <View style={styles.mealTypeButtons}>
              <TouchableOpacity style={styles.mealTypeButton} onPress={() => handleSaveMeal('breakfast')}>
                <Text style={styles.mealTypeText}>🌅 {language === 'tr' ? 'Kahvaltı' : 'Breakfast'}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.mealTypeButton} onPress={() => handleSaveMeal('lunch')}>
                <Text style={styles.mealTypeText}>☀️ {language === 'tr' ? 'Öğle' : 'Lunch'}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.mealTypeButton} onPress={() => handleSaveMeal('dinner')}>
                <Text style={styles.mealTypeText}>🌙 {language === 'tr' ? 'Akşam' : 'Dinner'}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.mealTypeButton} onPress={() => handleSaveMeal('snack')}>
                <Text style={styles.mealTypeText}>🍿 {language === 'tr' ? 'Atıştırmalık' : 'Snack'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {todayMeals.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>
              {language === 'tr' ? 'Bugünkü Yemekler' : 'Today\'s Meals'}
            </Text>
            {todayMeals.map((meal) => (
              <View key={meal.id} style={styles.mealCard}>
                <View style={styles.mealInfo}>
                  <Text style={styles.mealName}>{meal.food_name}</Text>
                  <Text style={styles.mealCalories}>{meal.calories} kcal</Text>
                </View>
              </View>
            ))}
          </>
        )}
      </ScrollView>
    );
  };

  const renderHistory = () => (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <Text style={styles.sectionTitle}>
        {language === 'tr' ? 'Geçmiş' : 'History'}
      </Text>
      <View style={styles.emptyState}>
        <Text style={styles.emptyStateText}>
          {language === 'tr' ? 'Geçmiş özelliği yakında!' : 'History feature coming soon!'}
        </Text>
      </View>
    </ScrollView>
  );

  const renderStats = () => (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <Text style={styles.sectionTitle}>
        {language === 'tr' ? 'İstatistikler' : 'Statistics'}
      </Text>
      <View style={styles.emptyState}>
        <Text style={styles.emptyStateText}>
          {language === 'tr' ? 'Grafikler yakında!' : 'Charts coming soon!'}
        </Text>
      </View>
    </ScrollView>
  );

  const renderPremium = () => (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <Text style={styles.sectionTitle}>Premium</Text>

      <View style={styles.premiumCard}>
        <Text style={styles.premiumTitle}>✨ Premium {language === 'tr' ? 'Özellikler' : 'Features'}</Text>
        <View style={styles.premiumFeature}>
          <Text style={styles.premiumFeatureText}>
            • {language === 'tr' ? 'Sınırsız tarama' : 'Unlimited scans'}
          </Text>
        </View>
        <View style={styles.premiumFeature}>
          <Text style={styles.premiumFeatureText}>
            • {language === 'tr' ? 'Reklamsız deneyim' : 'Ad-free experience'}
          </Text>
        </View>
        <View style={styles.premiumFeature}>
          <Text style={styles.premiumFeatureText}>
            • {language === 'tr' ? 'Detaylı istatistikler' : 'Detailed statistics'}
          </Text>
        </View>
        <View style={styles.premiumFeature}>
          <Text style={styles.premiumFeatureText}>
            • {language === 'tr' ? 'Yemek önerileri' : 'Meal recommendations'}
          </Text>
        </View>

        <TouchableOpacity
          style={styles.premiumButton}
          onPress={() =>
            Alert.alert(
              'Premium',
              language === 'tr'
                ? 'Uygulama içi satın alma yakında!'
                : 'In-app purchase coming soon!'
            )
          }
        >
          <Text style={styles.premiumButtonText}>
            🚀 {language === 'tr' ? 'Premium\'a Geç ($4.99/ay)' : 'Go Premium ($4.99/mo)'}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.adBanner}>
        <Text style={styles.adText}>📢 AdMob Banner (320x50)</Text>
      </View>
    </ScrollView>
  );

  if (showLogin) {
    return <SafeAreaView style={styles.safeArea}>{renderLogin()}</SafeAreaView>;
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.mainContainer}>
        {activeTab === 'home' && renderHome()}
        {activeTab === 'history' && renderHistory()}
        {activeTab === 'stats' && renderStats()}
        {activeTab === 'premium' && renderPremium()}

        <View style={styles.tabBar}>
          <TouchableOpacity style={styles.tabItem} onPress={() => setActiveTab('home')}>
            <Text style={[styles.tabIcon, activeTab === 'home' ? styles.tabIconActive : null]}>🏠</Text>
            <Text style={[styles.tabLabel, activeTab === 'home' ? styles.tabLabelActive : null]}>
              {language === 'tr' ? 'Ana Sayfa' : 'Home'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.tabItem} onPress={() => setActiveTab('history')}>
            <Text style={[styles.tabIcon, activeTab === 'history' ? styles.tabIconActive : null]}>📅</Text>
            <Text style={[styles.tabLabel, activeTab === 'history' ? styles.tabLabelActive : null]}>
              {language === 'tr' ? 'Geçmiş' : 'History'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.tabItem} onPress={() => setActiveTab('stats')}>
            <Text style={[styles.tabIcon, activeTab === 'stats' ? styles.tabIconActive : null]}>📊</Text>
            <Text style={[styles.tabLabel, activeTab === 'stats' ? styles.tabLabelActive : null]}>
              {language === 'tr' ? 'İstatistik' : 'Stats'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.tabItem} onPress={() => setActiveTab('premium')}>
            <Text style={[styles.tabIcon, activeTab === 'premium' ? styles.tabIconActive : null]}>✨</Text>
            <Text style={[styles.tabLabel, activeTab === 'premium' ? styles.tabLabelActive : null]}>
              Premium
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  mainContainer: {
    flex: 1,
  },
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollContent: {
    paddingBottom: 100,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 24,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: COLORS.text,
  },
  langToggle: {
    fontSize: 24,
  },
  statsCard: {
    marginHorizontal: 24,
    padding: 24,
    backgroundColor: COLORS.cardBg,
    borderRadius: 16,
    marginBottom: 16,
  },
  statsTitle: {
    fontSize: 18,
    color: COLORS.textSecondary,
    marginBottom: 8,
  },
  caloriesText: {
    fontSize: 32,
    fontWeight: 'bold',
    color: COLORS.text,
    marginBottom: 16,
  },
  progressBar: {
    height: 8,
    backgroundColor: COLORS.background,
    borderRadius: 4,
    marginBottom: 12,
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.primary,
    borderRadius: 4,
  },
  remainingText: {
    fontSize: 16,
    color: COLORS.textSecondary,
    marginBottom: 8,
  },
  scanCountText: {
    fontSize: 14,
    color: COLORS.primary,
    fontWeight: 'bold',
  },
  adBanner: {
    marginHorizontal: 24,
    padding: 20,
    backgroundColor: COLORS.cardBg,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 16,
    borderWidth: 2,
    borderColor: COLORS.primary,
    borderStyle: 'dashed',
  },
  adText: {
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  scanButtons: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    marginBottom: 24,
  },
  cameraButton: {
    flex: 1,
    backgroundColor: COLORS.primary,
    padding: 24,
    borderRadius: 16,
    alignItems: 'center',
    marginHorizontal: 8,
  },
  galleryButton: {
    flex: 1,
    backgroundColor: COLORS.secondary,
    padding: 24,
    borderRadius: 16,
    alignItems: 'center',
    marginHorizontal: 8,
  },
  buttonIcon: {
    fontSize: 40,
    marginBottom: 8,
  },
  buttonText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#fff',
    textAlign: 'center',
  },
  loadingContainer: {
    padding: 40,
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: COLORS.textSecondary,
  },
  resultCard: {
    marginHorizontal: 24,
    padding: 20,
    backgroundColor: COLORS.cardBg,
    borderRadius: 16,
    marginBottom: 24,
  },
  scannedImage: {
    width: '100%',
    height: 200,
    borderRadius: 12,
    marginBottom: 16,
  },
  foodName: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.text,
    marginBottom: 16,
    textAlign: 'center',
  },
  nutritionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 24,
  },
  nutritionItem: {
    width: '50%',
    alignItems: 'center',
    marginBottom: 16,
  },
  nutritionValue: {
    fontSize: 28,
    fontWeight: 'bold',
    color: COLORS.primary,
  },
  nutritionLabel: {
    fontSize: 14,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  saveLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.text,
    marginBottom: 12,
  },
  mealTypeButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  mealTypeButton: {
    width: '48%',
    backgroundColor: COLORS.background,
    padding: 16,
    borderRadius: 12,
    margin: '1%',
    alignItems: 'center',
  },
  mealTypeText: {
    fontSize: 14,
    color: COLORS.text,
    fontWeight: '600',
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.text,
    marginHorizontal: 24,
    marginBottom: 16,
  },
  mealCard: {
    marginHorizontal: 24,
    padding: 16,
    backgroundColor: COLORS.cardBg,
    borderRadius: 12,
    marginBottom: 12,
  },
  mealInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  mealName: {
    fontSize: 16,
    color: COLORS.text,
    fontWeight: '600',
  },
  mealCalories: {
    fontSize: 16,
    color: COLORS.primary,
    fontWeight: 'bold',
  },
  emptyState: {
    padding: 40,
    alignItems: 'center',
  },
  emptyStateText: {
    fontSize: 16,
    color: COLORS.textSecondary,
  },
  premiumCard: {
    marginHorizontal: 24,
    padding: 24,
    backgroundColor: COLORS.cardBg,
    borderRadius: 16,
    marginBottom: 24,
  },
  premiumTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.text,
    marginBottom: 20,
  },
  premiumFeature: {
    marginBottom: 12,
  },
  premiumFeatureText: {
    fontSize: 16,
    color: COLORS.textSecondary,
  },
  premiumButton: {
    backgroundColor: COLORS.warning,
    padding: 18,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 20,
  },
  premiumButtonText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
  },
  tabBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    backgroundColor: COLORS.cardBg,
    borderTopWidth: 1,
    borderTopColor: COLORS.background,
    paddingBottom: Platform.OS === 'ios' ? 20 : 8,
    paddingTop: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
  },
  tabIcon: {
    fontSize: 24,
    marginBottom: 4,
    opacity: 0.5,
  },
  tabIconActive: {
    opacity: 1,
  },
  tabLabel: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  tabLabelActive: {
    color: COLORS.primary,
    fontWeight: 'bold',
  },
  loginContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loginContent: {
    width: '85%',
    alignItems: 'center',
  },
  loginLogo: {
    fontSize: 80,
    marginBottom: 24,
  },
  loginTitle: {
    fontSize: 32,
    fontWeight: 'bold',
    color: COLORS.text,
    marginBottom: 12,
  },
  loginSubtitle: {
    fontSize: 18,
    color: COLORS.textSecondary,
    marginBottom: 40,
    textAlign: 'center',
  },
  loginFeatures: {
    width: '100%',
    backgroundColor: COLORS.cardBg,
    padding: 24,
    borderRadius: 16,
    marginBottom: 32,
  },
  loginFeature: {
    fontSize: 16,
    color: COLORS.text,
    marginBottom: 12,
  },
  googleLoginButton: {
    width: '100%',
    backgroundColor: '#fff',
    padding: 18,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 16,
  },
  googleLoginText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#000',
  },
  guestButton: {
    width: '100%',
    borderWidth: 2,
    borderColor: COLORS.primary,
    padding: 18,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 24,
  },
  guestButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.primary,
  },
  langSwitcher: {
    fontSize: 14,
    color: COLORS.textSecondary,
    marginTop: 16,
  },
});
