import { Platform } from 'react-native';
import { isRunningInExpoGo } from 'expo';
import * as SecureStore from 'expo-secure-store';
import { upcoming } from './events';
import { formatLocal } from './time';

const web = Platform.OS === 'web';
// Android 版 Expo Go 載入通知套件會出錯，所以不載入
export const canNotify = !web && !(Platform.OS === 'android' && isRunningInExpoGo());
const Notifications = canNotify ? require('expo-notifications') : null;

export async function load(key, fallback) {
  try {
    const raw = web ? globalThis.localStorage?.getItem(key) : await SecureStore.getItemAsync(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export async function save(key, value) {
  const raw = JSON.stringify(value);
  if (web) globalThis.localStorage?.setItem(key, raw);
  else await SecureStore.setItemAsync(key, raw);
}

if (canNotify) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
    }),
  });
}

export async function askPermission() {
  if (!canNotify) return false;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: '看盤提醒', importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  return (await Notifications.requestPermissionsAsync()).granted;
}

export async function notify(title, body) {
  if (canNotify) await Notifications.scheduleNotificationAsync({ content: { title, body }, trigger: null });
}

// 交給手機系統排程，App 關閉後仍會提醒
export async function scheduleEventReminders(enabled) {
  if (!canNotify) return 0;
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!enabled) return 0;
  const hour = 3600000;
  // iOS 最多保留 64 則排程通知
  const list = upcoming(new Date(Date.now() + hour)).slice(0, 30);
  for (const e of list) {
    await Notifications.scheduleNotificationAsync({
      content: { title: `1 小時後：${e.name}`, body: `${formatLocal(e.date)}。${e.why}` },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(e.date - hour), channelId: 'default' },
    });
  }
  return list.length;
}
