import type { AdminCategory, AdminPoll, Overview, PollAnalytics, PollStatus, Settings } from '../types';
import { percentages } from './results';
import { POLL_IMAGE_BUCKET, supabase } from './supabase';
import { AppError } from './util';

/* eslint-disable @typescript-eslint/no-explicit-any */

const POLL_COLUMNS =
  'id, slug, question, status, category_id, image_url, is_featured, is_sponsored, sponsor_name, scheduled_at, closes_at, published_at, created_at, total_votes, is_test, categories(name), poll_options(id, option_text, display_order)';

function toAdminPoll(row: any): AdminPoll {
  return {
    id: row.id,
    slug: row.slug,
    question: row.question,
    status: row.status,
    categoryId: row.category_id,
    categoryName: row.categories?.name ?? '',
    options: [...(row.poll_options ?? [])]
      .sort((a: any, b: any) => a.display_order - b.display_order)
      .map((o: any) => ({ id: o.id, text: o.option_text })),
    imageUrl: row.image_url,
    featured: row.is_featured,
    sponsored: row.is_sponsored,
    sponsorName: row.sponsor_name ?? '',
    scheduledAt: row.scheduled_at,
    closesAt: row.closes_at,
    publishedAt: row.published_at,
    createdAt: row.created_at,
    totalVotes: row.total_votes,
    isTest: !!row.is_test,
  };
}

export async function listPolls(): Promise<AdminPoll[]> {
  const { data, error } = await supabase.from('polls').select(POLL_COLUMNS).order('created_at', { ascending: false }).limit(300);
  if (error) throw error;
  return (data ?? []).map(toAdminPoll);
}

export async function getPoll(id: string): Promise<AdminPoll | null> {
  const { data, error } = await supabase.from('polls').select(POLL_COLUMNS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? toAdminPoll(data) : null;
}

export interface PollInput {
  id?: string;
  question: string;
  categoryId: string;
  options: { id?: string; text: string }[];
  imageUrl: string | null;
  status: PollStatus;
  scheduledAt: string | null;
  closesAt: string | null;
  featured: boolean;
  sponsored: boolean;
  sponsorName: string;
}

/** Saves the poll and its options in one database transaction. */
export async function savePoll(input: PollInput): Promise<{ id: string; slug: string; status: PollStatus }> {
  const { data, error } = await supabase.rpc('admin_save_poll', {
    p: {
      id: input.id ?? null,
      question: input.question,
      category_id: input.categoryId,
      options: input.options.map((o) => ({ id: o.id, text: o.text })),
      image_url: input.imageUrl,
      status: input.status,
      scheduled_at: input.scheduledAt,
      closes_at: input.closesAt,
      is_featured: input.featured,
      is_sponsored: input.sponsored,
      sponsor_name: input.sponsorName,
    },
  });
  if (error) throw error;
  return data as { id: string; slug: string; status: PollStatus };
}

export async function setPollStatus(id: string, status: 'draft' | 'published' | 'archived') {
  const { error } = await supabase.rpc('admin_set_status', { p_poll_id: id, p_status: status });
  if (error) throw error;
}

export async function resetVotes(id: string) {
  const { error } = await supabase.rpc('admin_reset_votes', { p_poll_id: id });
  if (error) throw error;
}

export async function deletePoll(id: string) {
  const { data, error } = await supabase.from('polls').delete().eq('id', id).select('id');
  if (error) throw error;
  // RLS hides rows instead of raising, so confirm the row really went.
  if (!data?.length) throw new AppError('The poll could not be deleted.');
}

export async function fetchOverview(): Promise<Overview> {
  const { data, error } = await supabase.rpc('admin_overview');
  if (error) throw error;
  const d = data as any;
  return {
    publishedPolls: d.published_polls,
    activePolls: d.active_polls,
    scheduledPolls: d.scheduled_polls,
    draftPolls: d.draft_polls,
    totalVotes: d.total_votes,
    votes24h: d.votes_24h,
    registeredUsers: d.registered_users,
    guestVoters: d.guest_voters,
    votersThisWeek: d.voters_this_week,
    weeklyReturningVoters: d.weekly_returning_voters,
    shareClicks: d.share_clicks,
    views: d.views,
    recent: (d.recent as any[]).map((r) => ({
      id: r.id,
      slug: r.slug,
      question: r.question,
      totalVotes: r.total_votes,
      votes24h: r.votes_24h,
      publishedAt: r.published_at,
    })),
  };
}

export async function fetchPollAnalytics(id: string): Promise<PollAnalytics> {
  const { data, error } = await supabase.rpc('admin_poll_analytics', { p_poll_id: id });
  if (error) throw error;
  const d = data as any;
  const pcts = percentages((d.options as any[]).map((o) => o.votes));
  return {
    id: d.id,
    slug: d.slug,
    question: d.question,
    status: d.status,
    category: d.category ?? '',
    scheduledAt: d.scheduled_at,
    closesAt: d.closes_at,
    publishedAt: d.published_at,
    closed: d.closed,
    totalVotes: d.total_votes,
    options: (d.options as any[]).map((o, i) => ({ id: o.id, text: o.text, votes: o.votes, pct: pcts[i] })),
    activity: d.activity,
    shares: d.shares,
    views: d.views,
    votesViaShare: d.votes_via_share,
  };
}

export async function listCategories(): Promise<AdminCategory[]> {
  const { data, error } = await supabase.from('categories').select('id, slug, name, is_active, display_order').order('display_order').order('name');
  if (error) throw error;
  return (data ?? []).map((c: any) => ({ id: c.id, slug: c.slug, name: c.name, isActive: c.is_active, displayOrder: c.display_order }));
}

export async function addCategory(name: string, displayOrder: number) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (!slug) throw new AppError('Category name needs letters or numbers.');
  const { error } = await supabase.from('categories').insert({ name: name.trim(), slug, display_order: displayOrder });
  if (error) throw /duplicate/i.test(error.message) ? new AppError('A category with this name already exists.') : error;
}

export async function updateCategory(id: string, patch: { name: string; displayOrder: number; isActive: boolean }) {
  const { data, error } = await supabase
    .from('categories')
    .update({ name: patch.name.trim(), display_order: patch.displayOrder, is_active: patch.isActive })
    .eq('id', id)
    .select('id');
  if (error) throw error;
  if (!data?.length) throw new AppError('The category could not be updated.');
}

export async function fetchSettings(): Promise<Settings> {
  const { data, error } = await supabase.from('app_settings').select('*').single();
  if (error) throw error;
  return {
    backgroundImageUrl: data.background_image_url ?? null,
    backgroundOpacity: data.background_opacity ?? 25,
    minVotesForSummary: data.min_votes_for_summary,
    votesPerMinutePerIp: data.votes_per_minute_per_ip,
    votesPerPollPerIpPerDay: data.votes_per_poll_per_ip_per_day,
  };
}

export async function saveSettings(s: Settings) {
  const { data, error } = await supabase
    .from('app_settings')
    .update({
      background_image_url: s.backgroundImageUrl,
      background_opacity: s.backgroundOpacity,
      min_votes_for_summary: s.minVotesForSummary,
      votes_per_minute_per_ip: s.votesPerMinutePerIp,
      votes_per_poll_per_ip_per_day: s.votesPerPollPerIpPerDay,
      updated_at: new Date().toISOString(),
    })
    .eq('id', true)
    .select('id');
  if (error) throw error;
  if (!data?.length) throw new AppError('Settings could not be saved.');
}

/**
 * Shrinks a phone photo before upload: long edge 1600px, JPEG. Camera photos of
 * 5 to 10 MB become a few hundred KB, which keeps uploads quick on mobile data
 * and the feed fast to load.
 */
async function compressImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new AppError('This file is not an image we can read. Try a JPG or PNG.');
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new AppError('Your browser could not prepare the image.');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new AppError('Your browser could not prepare the image.'))), 'image/jpeg', 0.84),
  );
}

/** Uploads to Supabase Storage and returns the public URL. */
export async function uploadPollImage(file: File, folder = new Date().toISOString().slice(0, 7)): Promise<string> {
  if (!file.type.startsWith('image/')) throw new AppError('Choose an image file.');
  const blob = await compressImage(file);
  const path = `${folder}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from(POLL_IMAGE_BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
  if (error) {
    throw new AppError(
      /bucket not found/i.test(error.message)
        ? 'Image storage is not set up yet. Run the storage migration in Supabase.'
        : `The image could not be uploaded: ${error.message}`,
    );
  }
  return supabase.storage.from(POLL_IMAGE_BUCKET).getPublicUrl(path).data.publicUrl;
}
