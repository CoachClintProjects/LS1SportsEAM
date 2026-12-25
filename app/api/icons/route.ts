import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceKey) {
      return NextResponse.json(
        { error: 'Icon registry is unavailable because server database credentials are not configured.' },
        { status: 503 },
      );
    }

    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data, error } = await supabase
      .from('icon_registry')
      .select('*')
      .order('icon_name', { ascending: true });

    if (error) throw error;
    return NextResponse.json(
      { icons: data || [] },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } },
    );
  } catch (error) {
    console.error('Error fetching icons:', error);
    return NextResponse.json(
      { error: 'Failed to fetch icons' },
      { status: 500 },
    );
  }
}
