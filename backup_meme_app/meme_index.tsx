import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Dimensions,
  Platform,
  KeyboardAvoidingView,
  Keyboard,
  Share,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';

const { width } = Dimensions.get('window');
const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || 'http://localhost:8001';

interface Template {
  id: string;
  name: string;
  image_url: string;
}

interface Meme {
  id: string;
  caption: string;
  image_base64: string;
  meme_type: string;
  language: string;
  created_at: string;
}

const COLORS = {
  primary: '#10B981',
  secondary: '#8B5CF6',
  background: '#0F172A',
  cardBg: '#1E293B',
  text: '#F1F5F9',
  textSecondary: '#94A3B8',
  accent: '#F59E0B',
  success: '#10B981',
  error: '#EF4444',
};

export default function App() {
  const [userIdentifier, setUserIdentifier] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'home' | 'template' | 'ai' | 'gallery' | 'premium'>('home');
  const [language, setLanguage] = useState<'tr' | 'en'>('tr');
  const [templates, setTemplates] = useState<Template[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(null);
  const [topic, setTopic] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [generatedMeme, setGeneratedMeme] = useState<any>(null);
  const [memeImage, setMemeImage] = useState<string>('');
  const [myMemes, setMyMemes] = useState<Meme[]>([]);
  const [selectedMeme, setSelectedMeme] = useState<Meme | null>(null);
  const [userStats, setUserStats] = useState<any>(null);
  const [showAdPlaceholder, setShowAdPlaceholder] = useState<boolean>(false);
  const [memeCount, setMemeCount] = useState<number>(0);
  const [showLogin, setShowLogin] = useState<boolean>(true);
  const [isGuest, setIsGuest] = useState<boolean>(false);

  useEffect(() => {
    initializeApp();
  }, []);

  useEffect(() => {
    if (activeTab === 'gallery' && userIdentifier) {
      loadMyMemes();
    }
    if (userIdentifier) {
      loadUserStats();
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
      await loadTemplates();
      
      // Check if already logged in as guest
      const guestMode = await AsyncStorage.getItem('guest_mode');
      if (guestMode === 'true') {
        setIsGuest(true);
        setShowLogin(false);
      }
    } catch (error) {
      console.error('Init error:', error);
    }
  };

  const loadTemplates = async () => {
    try {
      const response = await fetch(`${BACKEND_URL}/api/templates`);
      const data = await response.json();
      setTemplates(data.templates);
    } catch (error) {
      console.error('Error loading templates:', error);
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

  const handleGenerateCaption = async () => {
    if (!topic.trim()) {
      Alert.alert(
        language === 'tr' ? 'Uyarı' : 'Warning',
        language === 'tr' ? 'Lütfen bir konu girin' : 'Please enter a topic'
      );
      return;
    }

    Keyboard.dismiss();
    setLoading(true);
    setGeneratedMeme(null);

    try {
      const response = await fetch(`${BACKEND_URL}/api/memes/generate-caption`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topic.trim(),
          language,
          user_identifier: userIdentifier,
          template_id: selectedTemplate?.id,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || 'Caption generation failed');
      }

      setGeneratedMeme(data);
      setMemeImage(selectedTemplate?.image_url || '');
      await loadUserStats();
      
      // Show interstitial ad placeholder every 3 memes
      setMemeCount(prev => {
        const newCount = prev + 1;
        if (newCount % 3 === 0) {
          setShowAdPlaceholder(true);
          setTimeout(() => setShowAdPlaceholder(false), 3000);
        }
        return newCount;
      });
    } catch (error: any) {
      Alert.alert(
        language === 'tr' ? 'Hata' : 'Error',
        error.message || 'An error occurred'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateFullMeme = async () => {
    if (!topic.trim()) {
      Alert.alert(
        language === 'tr' ? 'Uyarı' : 'Warning',
        language === 'tr' ? 'Lütfen bir konu girin' : 'Please enter a topic'
      );
      return;
    }

    Keyboard.dismiss();
    setLoading(true);
    setGeneratedMeme(null);
    setMemeImage('');

    try {
      const response = await fetch(`${BACKEND_URL}/api/memes/generate-full`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topic.trim(),
          language,
          user_identifier: userIdentifier,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || 'Meme generation failed');
      }

      setGeneratedMeme(data);
      setMemeImage(data.image_base64);
      await loadUserStats();
      
      setMemeCount(prev => {
        const newCount = prev + 1;
        if (newCount % 3 === 0) {
          setShowAdPlaceholder(true);
          setTimeout(() => setShowAdPlaceholder(false), 3000);
        }
        return newCount;
      });
    } catch (error: any) {
      Alert.alert(
        language === 'tr' ? 'Hata' : 'Error',
        error.message || 'An error occurred'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSaveMeme = async () => {
    if (!generatedMeme || !memeImage) {
      Alert.alert(
        language === 'tr' ? 'Uyarı' : 'Warning',
        language === 'tr' ? 'Önce meme oluşturun' : 'Generate a meme first'
      );
      return;
    }

    try {
      const response = await fetch(`${BACKEND_URL}/api/memes/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_identifier: userIdentifier,
          caption: generatedMeme.caption,
          image_base64: memeImage,
          meme_type: activeTab === 'ai' ? 'ai_full' : 'template',
          language,
          template_id: selectedTemplate?.id,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || 'Save failed');
      }

      Alert.alert(
        language === 'tr' ? 'Başarılı!' : 'Success!',
        language === 'tr' ? 'Meme galeriye kaydedildi!' : 'Meme saved to gallery!',
        [
          {
            text: language === 'tr' ? 'Galeriye Git' : 'Go to Gallery',
            onPress: () => {
              setActiveTab('gallery');
              resetForm();
            },
          },
          { text: 'OK' },
        ]
      );
    } catch (error: any) {
      Alert.alert(
        language === 'tr' ? 'Hata' : 'Error',
        error.message || 'Save failed'
      );
    }
  };

  const handleShareMeme = async () => {
    try {
      await Share.share({
        message: generatedMeme.caption,
        title: 'Check out this meme!',
      });
    } catch (error) {
      console.error('Share error:', error);
    }
  };

  const resetForm = () => {
    setGeneratedMeme(null);
    setMemeImage('');
    setTopic('');
    setSelectedTemplate(null);
  };

  const loadMyMemes = async () => {
    try {
      const response = await fetch(`${BACKEND_URL}/api/memes/list/${userIdentifier}`);
      const data = await response.json();
      setMyMemes(data.memes || []);
    } catch (error) {
      console.error('Error loading memes:', error);
    }
  };

  const handleDeleteMeme = async (memeId: string) => {
    Alert.alert(
      language === 'tr' ? 'Sil' : 'Delete',
      language === 'tr' ? 'Bu meme\'i silmek istediğinize emin misiniz?' : 'Are you sure you want to delete this meme?',
      [
        { text: language === 'tr' ? 'İptal' : 'Cancel', style: 'cancel' },
        {
          text: language === 'tr' ? 'Sil' : 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await fetch(`${BACKEND_URL}/api/memes/${memeId}`, {
                method: 'DELETE',
              });
              await loadMyMemes();
              setSelectedMeme(null);
            } catch (error) {
              Alert.alert('Error', 'Delete failed');
            }
          },
        },
      ]
    );
  };

  const renderHome = () => (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>🤣 AI Meme Generator</Text>
        <Text style={styles.headerSubtitle}>
          {language === 'tr' ? 'Viral meme\'ler oluşturun!' : 'Create viral memes!'}
        </Text>
      </View>

      <View style={styles.languageToggle}>
        <TouchableOpacity
          style={[styles.langButton, language === 'tr' ? styles.langButtonActive : null]}
          onPress={() => setLanguage('tr')}
        >
          <Text style={[styles.langText, language === 'tr' ? styles.langTextActive : null]}>🇹🇷 TR</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.langButton, language === 'en' ? styles.langButtonActive : null]}
          onPress={() => setLanguage('en')}
        >
          <Text style={[styles.langText, language === 'en' ? styles.langTextActive : null]}>🇺🇸 EN</Text>
        </TouchableOpacity>
      </View>

      {userStats && (
        <View style={styles.statsCard}>
          <Text style={styles.statsText}>
            {userStats.is_premium
              ? (language === 'tr' ? '✨ Premium Üye' : '✨ Premium Member')
              : `🎯 ${language === 'tr' ? 'Kalan Meme' : 'Remaining Memes'}: ${userStats.remaining_memes}`}
          </Text>
        </View>
      )}

      {/* AdMob Banner Placeholder */}
      <View style={styles.adBanner}>
        <Text style={styles.adText}>📢 AdMob Banner (320x50)</Text>
      </View>

      <View style={styles.memeTypeGrid}>
        <TouchableOpacity
          style={styles.memeTypeCard}
          onPress={() => setActiveTab('template')}
        >
          <Text style={styles.memeTypeIcon}>🖼️</Text>
          <Text style={styles.memeTypeName}>
            {language === 'tr' ? 'Template Meme' : 'Template Meme'}
          </Text>
          <Text style={styles.memeTypeDesc}>
            {language === 'tr' ? 'Popüler template + AI caption' : 'Popular template + AI caption'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.memeTypeCard}
          onPress={() => setActiveTab('ai')}
        >
          <Text style={styles.memeTypeIcon}>🤖</Text>
          <Text style={styles.memeTypeName}>
            {language === 'tr' ? 'AI Meme' : 'AI Meme'}
          </Text>
          <Text style={styles.memeTypeDesc}>
            {language === 'tr' ? 'Tamamen AI ile oluştur' : 'Fully AI generated'}
          </Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );

  const renderTemplateScreen = () => (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.flex}
    >
      <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
        <Text style={styles.sectionTitle}>
          {language === 'tr' ? 'Template Meme Oluştur' : 'Create Template Meme'}
        </Text>

        <Text style={styles.label}>
          {language === 'tr' ? 'Template Seç' : 'Choose Template'}
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.templateScroll}>
          {templates.map((template) => (
            <TouchableOpacity
              key={template.id}
              style={[
                styles.templateCard,
                selectedTemplate?.id === template.id ? styles.templateCardSelected : null,
              ]}
              onPress={() => setSelectedTemplate(template)}
            >
              <Image source={{ uri: template.image_url }} style={styles.templateImage} />
              <Text style={styles.templateName}>{template.name}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <Text style={styles.label}>
          {language === 'tr' ? 'Meme Konusu' : 'Meme Topic'}
        </Text>
        <TextInput
          style={styles.input}
          placeholder={
            language === 'tr'
              ? 'Örn: Pazartesi sabahı iş'
              : 'e.g: Monday morning at work'
          }
          placeholderTextColor={COLORS.textSecondary}
          value={topic}
          onChangeText={setTopic}
          multiline
          numberOfLines={3}
        />

        <TouchableOpacity
          style={[styles.generateButton, loading ? styles.buttonDisabled : null]}
          onPress={handleGenerateCaption}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.generateButtonText}>
              🎨 {language === 'tr' ? 'Meme Oluştur' : 'Generate Meme'}
            </Text>
          )}
        </TouchableOpacity>

        {generatedMeme && memeImage && (
          <View style={styles.resultCard}>
            <Image source={{ uri: memeImage }} style={styles.memeResultImage} resizeMode="contain" />
            <Text style={styles.memeCaption}>{generatedMeme.caption}</Text>

            <View style={styles.actionButtons}>
              <TouchableOpacity style={styles.saveButton} onPress={handleSaveMeme}>
                <Text style={styles.saveButtonText}>💾 {language === 'tr' ? 'Kaydet' : 'Save'}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.shareButton} onPress={handleShareMeme}>
                <Text style={styles.shareButtonText}>📤 {language === 'tr' ? 'Paylaş' : 'Share'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );

  const renderAIScreen = () => (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.flex}
    >
      <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
        <Text style={styles.sectionTitle}>
          {language === 'tr' ? 'AI Meme Oluştur' : 'Create AI Meme'}
        </Text>

        <Text style={styles.infoText}>
          {language === 'tr'
            ? '🤖 AI hem görseli hem de caption\'ı oluşturacak (30-60 saniye sürebilir)'
            : '🤖 AI will generate both image and caption (may take 30-60 seconds)'}
        </Text>

        <Text style={styles.label}>
          {language === 'tr' ? 'Meme Konusu' : 'Meme Topic'}
        </Text>
        <TextInput
          style={styles.input}
          placeholder={
            language === 'tr'
              ? 'Örn: Programcılar bug bulduğunda'
              : 'e.g: Programmers finding bugs'
          }
          placeholderTextColor={COLORS.textSecondary}
          value={topic}
          onChangeText={setTopic}
          multiline
          numberOfLines={4}
        />

        <TouchableOpacity
          style={[styles.generateButton, loading ? styles.buttonDisabled : null]}
          onPress={handleGenerateFullMeme}
          disabled={loading}
        >
          {loading ? (
            <View>
              <ActivityIndicator color="#fff" />
              <Text style={styles.loadingText}>
                {language === 'tr' ? 'AI meme oluşturuyor...' : 'AI generating meme...'}
              </Text>
            </View>
          ) : (
            <Text style={styles.generateButtonText}>
              🤖 {language === 'tr' ? 'AI Meme Oluştur' : 'Generate AI Meme'}
            </Text>
          )}
        </TouchableOpacity>

        {generatedMeme && memeImage && (
          <View style={styles.resultCard}>
            <Image source={{ uri: memeImage }} style={styles.memeResultImage} resizeMode="contain" />
            <Text style={styles.memeCaption}>{generatedMeme.caption}</Text>

            <View style={styles.actionButtons}>
              <TouchableOpacity style={styles.saveButton} onPress={handleSaveMeme}>
                <Text style={styles.saveButtonText}>💾 {language === 'tr' ? 'Kaydet' : 'Save'}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.shareButton} onPress={handleShareMeme}>
                <Text style={styles.shareButtonText}>📤 {language === 'tr' ? 'Paylaş' : 'Share'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );

  const renderGallery = () => (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <Text style={styles.sectionTitle}>
        {language === 'tr' ? 'Meme Galerim' : 'My Meme Gallery'}
      </Text>

      {/* AdMob Banner */}
      <View style={styles.adBanner}>
        <Text style={styles.adText}>📢 AdMob Banner (320x50)</Text>
      </View>

      {myMemes.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyStateText}>
            {language === 'tr' ? 'Henüz meme yok' : 'No memes yet'}
          </Text>
          <Text style={styles.emptyStateSubtext}>
            {language === 'tr' ? 'Hemen bir meme oluşturun!' : 'Create a meme now!'}
          </Text>
        </View>
      ) : (
        <View style={styles.galleryGrid}>
          {myMemes.map((meme) => (
            <TouchableOpacity
              key={meme.id}
              style={styles.galleryCard}
              onPress={() => setSelectedMeme(meme)}
            >
              {meme.image_base64 && (
                <Image
                  source={{ uri: meme.image_base64 }}
                  style={styles.galleryImage}
                  resizeMode="cover"
                />
              )}
              <View style={styles.galleryCardContent}>
                <Text style={styles.galleryCardCaption} numberOfLines={2}>
                  {meme.caption}
                </Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      )}

      <Modal visible={!!selectedMeme} animationType="slide" onRequestClose={() => setSelectedMeme(null)}>
        <SafeAreaView style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <TouchableOpacity onPress={() => setSelectedMeme(null)}>
              <Text style={styles.modalCloseText}>✕ {language === 'tr' ? 'Kapat' : 'Close'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => selectedMeme && handleDeleteMeme(selectedMeme.id)}
            >
              <Text style={styles.modalDeleteText}>🗑️ {language === 'tr' ? 'Sil' : 'Delete'}</Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.modalContent}>
            {selectedMeme && (
              <>
                {selectedMeme.image_base64 && (
                  <Image
                    source={{ uri: selectedMeme.image_base64 }}
                    style={styles.modalImage}
                    resizeMode="contain"
                  />
                )}
                <Text style={styles.modalCaption}>{selectedMeme.caption}</Text>
              </>
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </ScrollView>
  );

  const renderPremium = () => (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <Text style={styles.sectionTitle}>
        {language === 'tr' ? 'Premium' : 'Premium'}
      </Text>

      <View style={styles.premiumCard}>
        <Text style={styles.premiumTitle}>✨ {language === 'tr' ? 'Premium Özellikler' : 'Premium Features'}</Text>
        <View style={styles.premiumFeature}>
          <Text style={styles.premiumFeatureText}>
            • {language === 'tr' ? 'Sınırsız meme oluşturma' : 'Unlimited meme generation'}
          </Text>
        </View>
        <View style={styles.premiumFeature}>
          <Text style={styles.premiumFeatureText}>
            • {language === 'tr' ? 'Reklamsız deneyim' : 'Ad-free experience'}
          </Text>
        </View>
        <View style={styles.premiumFeature}>
          <Text style={styles.premiumFeatureText}>
            • {language === 'tr' ? 'Watermark kaldırma' : 'Remove watermark'}
          </Text>
        </View>
        <View style={styles.premiumFeature}>
          <Text style={styles.premiumFeatureText}>
            • {language === 'tr' ? 'Özel AI modelleri' : 'Special AI models'}
          </Text>
        </View>

        <TouchableOpacity
          style={styles.premiumButton}
          onPress={() =>
            Alert.alert(
              'Premium',
              language === 'tr'
                ? 'Uygulama içi satın alma yakında eklenecek!'
                : 'In-app purchase coming soon!'
            )
          }
        >
          <Text style={styles.premiumButtonText}>
            🚀 {language === 'tr' ? 'Premium\'a Geç' : 'Go Premium'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* AdMob Banner */}
      <View style={styles.adBanner}>
        <Text style={styles.adText}>📢 AdMob Banner (320x50)</Text>
      </View>
    </ScrollView>
  );

  const renderLogin = () => (
    <View style={styles.loginContainer}>
      <View style={styles.loginContent}>
        <Text style={styles.loginLogo}>🤣</Text>
        <Text style={styles.loginTitle}>AI Meme Generator</Text>
        <Text style={styles.loginSubtitle}>
          {language === 'tr' 
            ? 'Viral meme\'ler oluşturun!'
            : 'Create viral memes!'}
        </Text>

        <View style={styles.loginFeatures}>
          <Text style={styles.loginFeature}>✨ {language === 'tr' ? 'AI ile meme caption' : 'AI meme captions'}</Text>
          <Text style={styles.loginFeature}>🎨 {language === 'tr' ? 'Popüler template\'ler' : 'Popular templates'}</Text>
          <Text style={styles.loginFeature}>💾 {language === 'tr' ? 'Galerinde sakla' : 'Save to gallery'}</Text>
        </View>

        <TouchableOpacity
          style={styles.googleLoginButton}
          onPress={() => Alert.alert(
            'Google Login',
            language === 'tr'
              ? 'Google OAuth entegrasyonu hazır! Production\'da aktif olacak.'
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
            await AsyncStorage.setItem('guest_mode', 'true');
            setIsGuest(true);
            setShowLogin(false);
          }}
        >
          <Text style={styles.guestButtonText}>
            {language === 'tr' ? 'Misafir Olarak Devam Et (5 meme/gün)' : 'Continue as Guest (5 memes/day)'}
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

  return (
    <SafeAreaView style={styles.safeArea}>
      {showLogin ? (
        renderLogin()
      ) : (
        <View style={styles.mainContainer}>
          {activeTab === 'home' && renderHome()}
          {activeTab === 'template' && renderTemplateScreen()}
          {activeTab === 'ai' && renderAIScreen()}
          {activeTab === 'gallery' && renderGallery()}
          {activeTab === 'premium' && renderPremium()}

          {/* Interstitial Ad Placeholder */}
          {showAdPlaceholder && (
            <Modal visible={showAdPlaceholder} transparent animationType="fade">
              <View style={styles.interstitialAd}>
                <Text style={styles.interstitialAdText}>📢 AdMob Interstitial Ad</Text>
                <Text style={styles.interstitialAdSubtext}>Reklam yükleniyor...</Text>
                <TouchableOpacity
                  style={styles.interstitialClose}
                  onPress={() => setShowAdPlaceholder(false)}
                >
                  <Text style={styles.interstitialCloseText}>✕ Kapat</Text>
                </TouchableOpacity>
              </View>
            </Modal>
          )}

          <View style={styles.tabBar}>
            <TouchableOpacity style={styles.tabItem} onPress={() => setActiveTab('home')}>
              <Text style={[styles.tabIcon, activeTab === 'home' ? styles.tabIconActive : null]}>🏠</Text>
              <Text style={[styles.tabLabel, activeTab === 'home' ? styles.tabLabelActive : null]}>
                {language === 'tr' ? 'Ana Sayfa' : 'Home'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.tabItem} onPress={() => setActiveTab('template')}>
              <Text style={[styles.tabIcon, activeTab === 'template' ? styles.tabIconActive : null]}>🖼️</Text>
              <Text style={[styles.tabLabel, activeTab === 'template' ? styles.tabLabelActive : null]}>
                {language === 'tr' ? 'Template' : 'Template'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.tabItem} onPress={() => setActiveTab('ai')}>
              <Text style={[styles.tabIcon, activeTab === 'ai' ? styles.tabIconActive : null]}>🤖</Text>
              <Text style={[styles.tabLabel, activeTab === 'ai' ? styles.tabLabelActive : null]}>
                AI Meme
              </Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.tabItem} onPress={() => setActiveTab('gallery')}>
              <Text style={[styles.tabIcon, activeTab === 'gallery' ? styles.tabIconActive : null]}>📸</Text>
              <Text style={[styles.tabLabel, activeTab === 'gallery' ? styles.tabLabelActive : null]}>
                {language === 'tr' ? 'Galeri' : 'Gallery'}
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
      )}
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
  flex: {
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
    padding: 24,
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 32,
    fontWeight: 'bold',
    color: COLORS.text,
    marginBottom: 8,
  },
  headerSubtitle: {
    fontSize: 16,
    color: COLORS.textSecondary,
  },
  languageToggle: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: 16,
    paddingHorizontal: 24,
  },
  langButton: {
    paddingHorizontal: 24,
    paddingVertical: 10,
    backgroundColor: COLORS.cardBg,
    marginHorizontal: 8,
    borderRadius: 20,
  },
  langButtonActive: {
    backgroundColor: COLORS.primary,
  },
  langText: {
    fontSize: 16,
    color: COLORS.textSecondary,
  },
  langTextActive: {
    color: '#fff',
    fontWeight: 'bold',
  },
  statsCard: {
    marginHorizontal: 24,
    padding: 16,
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 16,
  },
  statsText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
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
  memeTypeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 16,
  },
  memeTypeCard: {
    width: (width - 64) / 2,
    margin: 8,
    padding: 20,
    backgroundColor: COLORS.cardBg,
    borderRadius: 16,
    alignItems: 'center',
    minHeight: 150,
    justifyContent: 'center',
  },
  memeTypeIcon: {
    fontSize: 48,
    marginBottom: 12,
  },
  memeTypeName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.text,
    marginBottom: 8,
  },
  memeTypeDesc: {
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  sectionTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.text,
    marginHorizontal: 24,
    marginBottom: 16,
    marginTop: 16,
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.text,
    marginHorizontal: 24,
    marginBottom: 12,
    marginTop: 8,
  },
  templateScroll: {
    marginBottom: 16,
    paddingHorizontal: 16,
  },
  templateCard: {
    width: 120,
    marginHorizontal: 8,
    backgroundColor: COLORS.cardBg,
    borderRadius: 12,
    padding: 8,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  templateCardSelected: {
    borderColor: COLORS.primary,
  },
  templateImage: {
    width: 104,
    height: 104,
    borderRadius: 8,
  },
  templateName: {
    fontSize: 11,
    color: COLORS.text,
    marginTop: 6,
    textAlign: 'center',
  },
  input: {
    marginHorizontal: 24,
    padding: 16,
    backgroundColor: COLORS.cardBg,
    borderRadius: 12,
    color: COLORS.text,
    fontSize: 16,
    minHeight: 100,
    textAlignVertical: 'top',
    marginBottom: 24,
  },
  generateButton: {
    marginHorizontal: 24,
    backgroundColor: COLORS.primary,
    padding: 18,
    borderRadius: 12,
    alignItems: 'center',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  generateButtonText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
  },
  loadingText: {
    marginTop: 8,
    fontSize: 14,
    color: '#fff',
    textAlign: 'center',
  },
  infoText: {
    marginHorizontal: 24,
    fontSize: 14,
    color: COLORS.textSecondary,
    marginBottom: 16,
    textAlign: 'center',
  },
  resultCard: {
    marginHorizontal: 24,
    marginTop: 24,
    padding: 20,
    backgroundColor: COLORS.cardBg,
    borderRadius: 16,
  },
  memeResultImage: {
    width: '100%',
    height: 300,
    borderRadius: 12,
    marginBottom: 16,
  },
  memeCaption: {
    fontSize: 16,
    lineHeight: 24,
    color: COLORS.text,
    marginBottom: 16,
    textAlign: 'center',
    fontWeight: '600',
  },
  actionButtons: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  saveButton: {
    flex: 1,
    backgroundColor: COLORS.success,
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginRight: 8,
  },
  saveButtonText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#fff',
  },
  shareButton: {
    flex: 1,
    backgroundColor: COLORS.secondary,
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginLeft: 8,
  },
  shareButtonText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#fff',
  },
  galleryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 16,
  },
  galleryCard: {
    width: (width - 64) / 2,
    margin: 8,
    backgroundColor: COLORS.cardBg,
    borderRadius: 16,
    overflow: 'hidden',
  },
  galleryImage: {
    width: '100%',
    height: 150,
  },
  galleryCardContent: {
    padding: 12,
  },
  galleryCardCaption: {
    fontSize: 12,
    color: COLORS.text,
  },
  emptyState: {
    alignItems: 'center',
    marginTop: 60,
  },
  emptyStateText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.text,
  },
  emptyStateSubtext: {
    fontSize: 16,
    color: COLORS.textSecondary,
    marginTop: 8,
  },
  modalContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.cardBg,
  },
  modalCloseText: {
    fontSize: 16,
    color: COLORS.primary,
    fontWeight: '600',
  },
  modalDeleteText: {
    fontSize: 16,
    color: COLORS.error,
    fontWeight: '600',
  },
  modalContent: {
    padding: 24,
  },
  modalImage: {
    width: '100%',
    height: 400,
    borderRadius: 16,
    marginBottom: 20,
  },
  modalCaption: {
    fontSize: 18,
    lineHeight: 28,
    color: COLORS.text,
    textAlign: 'center',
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
    backgroundColor: COLORS.accent,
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
  interstitialAd: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.95)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  interstitialAdText: {
    fontSize: 24,
    color: '#fff',
    marginBottom: 16,
  },
  interstitialAdSubtext: {
    fontSize: 16,
    color: COLORS.textSecondary,
    marginBottom: 32,
  },
  interstitialClose: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  interstitialCloseText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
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
    fontSize: 10,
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
