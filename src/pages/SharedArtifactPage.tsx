import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Box, Typography } from '@mui/material';

const SUPABASE_URL = process.env.REACT_APP_SUPABASE_URL;

// Public, unauthenticated page for viewing an agent-generated artifact that's
// been published to the public "artifacts" Storage bucket. Rendered in an
// iframe (not dangerouslySetInnerHTML) so a shared artifact's own JS/CSS runs
// in an isolated document and can never touch the dashboard's own auth state,
// Supabase client, or DOM. Fetching the HTML and using srcDoc also avoids the
// Storage bucket's text/plain response and restrictive sandbox CSP.
const SharedArtifactPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [html, setHtml] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);

  const validId = !!id && /^[a-zA-Z0-9_-]+$/.test(id);

  useEffect(() => {
    if (!validId || !id) return;

    let cancelled = false;
    setHtml(null);
    setLoadError(false);

    fetch(`${SUPABASE_URL}/storage/v1/object/public/artifacts/${id}.html`)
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
  }, [id, validId]);

  if (!validId) {
    return (
      <Box sx={{ p: 4 }}>
        <Typography color="text.secondary">Invalid artifact link.</Typography>
      </Box>
    );
  }

  if (loadError) {
    return (
      <Box sx={{ p: 4 }}>
        <Typography color="text.secondary">This artifact could not be loaded. The link may be invalid or the artifact may no longer be available.</Typography>
      </Box>
    );
  }

  if (html === null) {
    return (
      <Box sx={{ p: 4 }}>
        <Typography color="text.secondary">Loading artifact…</Typography>
      </Box>
    );
  }

  return (
    <iframe
      title={`Shared artifact ${id}`}
      srcDoc={html}
      sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
      style={{ border: 'none', width: '100vw', height: '100vh', display: 'block' }}
    />
  );
};

export default SharedArtifactPage;
