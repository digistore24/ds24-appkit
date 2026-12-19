// Copyright (c) 2026 Digistore24 Inc, St. Petersburg, USA
// SPDX-License-Identifier: MIT

// For the page policy in proxy.ts: which addresses a page may fetch media from and
// upload to. Imports nothing, because that file runs in front of every page.

/**
 * The address uploaded media comes from, when that is a bucket. Read from the
 * environment at request time: these are set at the host, after the build.
 *
 * @param {Record<string, string | undefined>} env
 * @returns {string[]}
 */
export function mediaOrigins(env) {
  if (env.MEDIA_DRIVER?.trim() !== "s3") return [];
  const origins = [];
  for (const value of [env.MEDIA_S3_ENDPOINT, env.MEDIA_S3_PUBLIC_BASE_URL]) {
    if (!value?.trim()) continue;
    try {
      const { origin } = new URL(value.trim());
      if (origin !== "null" && !origins.includes(origin)) origins.push(origin);
    } catch {
      // Not an address. lib/media/store.ts says so in its own words.
    }
  }
  return origins;
}
