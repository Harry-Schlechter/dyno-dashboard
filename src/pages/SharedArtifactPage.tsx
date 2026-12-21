import React from 'react';
import { useParams } from 'react-router-dom';
import { Box, Typography } from '@mui/material';
import { useArtifactHtml } from '../hooks/useArtifactHtml';

// Public, unauthenticated page for viewing an agent-generated artifact that's
// been published to the public "artifacts" Storage bucket. Rendered in an
// iframe (not dangerouslySetInnerHTML) so a shared artifact's own JS/CSS runs
// in an isolated document and can never touch the dashboard's own auth state,
// Supabase client, or DOM. Fetching the HTML and using srcDoc (via
// useArtifactHtml) also avoids the Storage bucket's text/plain response and
// restrictive sandbox CSP.
const SharedArtifactPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const validId = !!id && /^[a-zA-Z0-9_-]+$/.test(id);
  const { html, loadError } = useArtifactHtml(validId ? `${id}.html` : null);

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
