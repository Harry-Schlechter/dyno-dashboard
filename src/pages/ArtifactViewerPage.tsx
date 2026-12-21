import React from 'react';
import { useParams, Link as RouterLink } from 'react-router-dom';
import { Box, Typography } from '@mui/material';
import { useArtifact } from '../hooks/useArtifacts';
import { useArtifactHtml } from '../hooks/useArtifactHtml';
import LoadingSkeleton from '../components/common/LoadingSkeleton';

// Authenticated viewer for a private artifact — looks up the row (RLS-gated to its owner)
// first, then renders the same public Storage object /shared/:id already uses, via srcDoc
// (see useArtifactHtml). The row lookup is the actual access control; the object itself
// sits in the same public bucket either way, same trust model SharedArtifactPage.tsx assumes.
const ArtifactViewerPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { artifact, loading } = useArtifact(slug);
  const { html, loadError } = useArtifactHtml(artifact?.storage_path);

  if (loading) {
    return <LoadingSkeleton variant="card" count={2} />;
  }

  if (!artifact) {
    return (
      <Box>
        <Typography variant="h5" fontWeight={700}>Artifact not found</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          No artifact with slug "{slug}", or you don't have access to it.
        </Typography>
        <Typography variant="body2" sx={{ mt: 2 }}>
          <RouterLink to="/artifacts">← Back to all artifacts</RouterLink>
        </Typography>
      </Box>
    );
  }

  if (loadError) {
    return (
      <Box sx={{ p: 4 }}>
        <Typography color="text.secondary">This artifact could not be loaded.</Typography>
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
      title={artifact.title}
      srcDoc={html}
      sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
      style={{ border: 'none', width: '100%', height: 'calc(100vh - 32px)', display: 'block' }}
    />
  );
};

export default ArtifactViewerPage;
