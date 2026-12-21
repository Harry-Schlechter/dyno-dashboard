import { useEffect, useState } from 'react';

const SUPABASE_URL = process.env.REACT_APP_SUPABASE_URL;

// Fetches an artifact's HTML and returns it for srcDoc rendering rather than a plain iframe
// src — the Storage bucket serves .html objects as text/plain, so a direct src shows raw
// source instead of rendering it. Shared between SharedArtifactPage (public) and
// ArtifactViewerPage (authenticated); both point at the same public bucket either way.
export function useArtifactHtml(storagePath: string | null | undefined) {
  const [html, setHtml] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    if (!storagePath) return;

    let cancelled = false;
    setHtml(null);
    setLoadError(false);

    fetch(`${SUPABASE_URL}/storage/v1/object/public/artifacts/${storagePath}`)
      .then((response) => {
        if (!response.ok) throw new Error(`Artifact request failed: ${response.status}`);
        return response.text();
      })
      .then((content) => {
        if (!cancelled) setHtml(content);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });

    return () => { cancelled = true; };
  }, [storagePath]);

  return { html, loadError };
}
