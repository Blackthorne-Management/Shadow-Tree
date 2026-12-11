// Photos (workouts) and videos (skill proof): capture or pick, then upload to the
// member's own folder in Tree's private storage buckets.
import * as Crypto from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { supabase } from './supabase';

export interface Picked {
  uri: string;
  mimeType: string;
  /** When the video or photo was taken (camera: now; library: the file's date when we can read it). */
  takenAt: Date | null;
  durationSec: number | null;
}

export async function capture(kind: 'photo' | 'video', from: 'camera' | 'library'): Promise<Picked | null> {
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: kind === 'photo' ? ['images'] : ['videos'],
    quality: 0.7,
    videoMaxDuration: 90,
    videoQuality: ImagePicker.UIImagePickerControllerQualityType.Medium, // about 720p on iPhone: smaller uploads
    exif: false,
  };
  if (from === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) throw new Error('Camera permission is needed.');
  }
  const res = from === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (res.canceled || !res.assets[0]) return null;
  const a = res.assets[0];
  let takenAt: Date | null = from === 'camera' ? new Date() : null;
  if (from === 'library' && a.assetId && Platform.OS !== 'web') {
    try {
      const ML = await import('expo-media-library/legacy');
      const perm = await ML.requestPermissionsAsync();
      if (perm.granted) {
        const info = await ML.getAssetInfoAsync(a.assetId);
        if (info.creationTime) takenAt = new Date(info.creationTime);
      }
    } catch { /* keep null: the app asks the member to film again */ }
  }
  if (from === 'library' && Platform.OS === 'web') takenAt = new Date(); // web is for testing only
  const duration = a.duration ? (a.duration > 1000 ? a.duration / 1000 : a.duration) : null;
  return { uri: a.uri, mimeType: a.mimeType ?? (kind === 'photo' ? 'image/jpeg' : 'video/mp4'), takenAt, durationSec: duration };
}

const ext = (mime: string) => (mime.includes('png') ? 'png' : mime.includes('heic') ? 'heic' : mime.includes('webp') ? 'webp'
  : mime.includes('quicktime') ? 'mov' : mime.includes('webm') ? 'webm' : mime.startsWith('video') ? 'mp4' : 'jpg');

/** Upload to "<user id>/<name>" in a Tree bucket. Returns the storage path and a SHA-256 fingerprint. */
export async function upload(bucket: 'tree-videos' | 'tree-photos', userId: string, picked: Picked): Promise<{ path: string; fingerprint: string }> {
  const body = await (await fetch(picked.uri)).arrayBuffer();
  const hash = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, body);
  const fingerprint = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const path = `${userId}/${Date.now()}-${fingerprint.slice(0, 8)}.${ext(picked.mimeType)}`;
  const { error } = await supabase.storage.from(bucket).upload(path, body, { contentType: picked.mimeType, upsert: false });
  if (error) throw error;
  return { path, fingerprint };
}

export async function signedUrl(bucket: 'tree-videos' | 'tree-photos', path: string): Promise<string | null> {
  const { data } = await supabase.storage.from(bucket).createSignedUrl(path, 600);
  return data?.signedUrl ?? null;
}
