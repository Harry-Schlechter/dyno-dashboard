import React from 'react';
import { useParams } from 'react-router-dom';
import { Box, Typography } from '@mui/material';

const SUPABASE_URL = process.env.REACT_APP_SUPABASE_URL;

// Public, unauthenticated page for viewing an agent-generated artifact that's
// been published to the public "artifacts" Storage bucket. Rendered in an
// iframe (not dangerouslySetInnerHTML) so a shared artifact's own JS/CSS runs
// in an isolated document and can never touch the dashboard's own auth state,
// Supabase client, or DOM.
const SharedArtifactPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();

  if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) {
    return (
      <Box sx={{ p: 4 }}>
        <Typography color="text.secondary">Invalid artifact link.</Typography>
      </Box>
    );
  }

  const src = `${SUPABASE_URL}/storage/v1/object/public/artifacts/${id}.html`;

  return (
    <iframe
      title={`Shared artifact ${id}`}
      src={src}
      style={{ border: 'none', width: '100vw', height: '100vh', display: 'block' }}
    />
  );
};

export default SharedArtifactPage;
