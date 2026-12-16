import React, { useState } from 'react';
import { Box, Button, Chip, Collapse, Dialog, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { TYPE_COLORS } from './GraphView';

export type TimelineClaim = {
  id: string;
  claim: string;
  status: string;
  occurred_at: string | null;
  created_at: string;
  sourceTitle: string | null;
  sourceExcerpt: string | null;
  sourceType: string | null;
  supersededByClaim: string | null;
  supersedesClaim: string | null;
  correctionReason: string | null;
};

export type TimelineEntity = { id: string; name: string; entity_type: string; description: string | null };

const formatDate = (claim: TimelineClaim) => {
  const date = claim.occurred_at || claim.created_at;
  if (!date) return 'Undated';
  return new Date(date).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

const formatFull = (date: string | null) =>
  date ? new Date(date).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Unknown';

const EntityTimeline: React.FC<{
  entity: TimelineEntity;
  claims: TimelineClaim[];
  onClose: () => void;
  onCorrect: (claimId: string, currentText: string) => void;
  horizontal?: boolean;
}> = ({ entity, claims, onClose, onCorrect, horizontal = false }) => {
  const [descOpen, setDescOpen] = useState(false);
  const [detail, setDetail] = useState<TimelineClaim | null>(null);
  const color = TYPE_COLORS[entity.entity_type] || '#94a3b8';
  const sorted = [...claims].sort((a, b) => {
    const da = a.occurred_at || a.created_at, db = b.occurred_at || b.created_at;
    return new Date(da).getTime() - new Date(db).getTime();
  });

  const card = (c: TimelineClaim) => {
    const superseded = c.status === 'superseded';
    return (
      <Box
        key={c.id}
        onClick={() => setDetail(c)}
        sx={{
          position: 'relative', cursor: 'pointer', opacity: superseded ? 0.5 : 1, borderRadius: 1.5, p: 1,
          ...(horizontal ? { minWidth: 220, maxWidth: 260 } : { pl: 3.5 }),
          '&:hover': { bgcolor: 'action.hover' },
        }}
      >
        {!horizontal && (
          <Box sx={{
            position: 'absolute', left: 13, top: '50%', mt: '-5px', width: 10, height: 10, borderRadius: '50%', bgcolor: color,
            border: '2px solid', borderColor: 'background.paper',
          }} />
        )}
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
          {horizontal && <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: color, flexShrink: 0 }} />}
          <Typography variant="caption" color="text.secondary" fontWeight={600}>{formatDate(c)}</Typography>
          {superseded && <Chip size="small" label="corrected" variant="outlined" sx={{ height: 18, fontSize: 10 }} />}
        </Stack>
        <Typography
          variant="body2"
          sx={{
            mt: 0.25, textDecoration: superseded ? 'line-through' : 'none',
            ...(horizontal ? { display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' } : { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }),
          }}
        >
          {c.claim}
        </Typography>
        {c.sourceTitle && (
          <Typography variant="caption" color="text.disabled" sx={{ display: 'block', mt: 0.25 }}>
            {c.sourceTitle}
          </Typography>
        )}
      </Box>
    );
  };

  return (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: horizontal ? 'row' : 'column' }}>
      <Stack
        direction={horizontal ? 'column' : 'row'}
        alignItems={horizontal ? 'stretch' : 'flex-start'}
        justifyContent="space-between"
        spacing={horizontal ? 1 : 0}
        sx={horizontal
          ? { p: 1.5, borderRight: '1px solid', borderColor: 'divider', minWidth: 210, maxWidth: 240 }
          : { p: 2, pb: 1 }}
      >
        <Stack direction="row" spacing={1.5} alignItems="center" justifyContent="space-between">
          <Stack direction="row" spacing={1.25} alignItems="center" minWidth={0}>
            <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: color, flexShrink: 0 }} />
            <Box minWidth={0}>
              <Typography variant={horizontal ? 'subtitle1' : 'h6'} fontWeight={700} noWrap>{entity.name}</Typography>
              <Chip size="small" label={entity.entity_type} sx={{ bgcolor: color, color: '#0b1020', fontWeight: 600, height: 20 }} />
            </Box>
          </Stack>
          <Tooltip title="Close">
            <IconButton size="small" onClick={onClose}><CloseIcon fontSize="small" /></IconButton>
          </Tooltip>
        </Stack>
        {entity.description && (
          <Box>
            <Button
              size="small"
              onClick={() => setDescOpen((v) => !v)}
              endIcon={<ExpandMoreIcon fontSize="small" sx={{ transform: descOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />}
              sx={{ color: 'text.secondary', px: 0 }}
            >
              Background note
            </Button>
            <Collapse in={descOpen}>
              <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'pre-wrap', pb: 1 }}>{entity.description}</Typography>
            </Collapse>
          </Box>
        )}
        <Typography variant="caption" color="text.secondary">
          {sorted.length} claim{sorted.length === 1 ? '' : 's'}, chronological · click one for details
        </Typography>
      </Stack>

      <Box sx={{ flex: 1, overflow: horizontal ? 'auto hidden' : 'hidden auto', p: 1.5 }}>
        {sorted.length === 0 ? (
          <Typography variant="body2" color="text.secondary" sx={{ p: 1 }}>No claims linked to this entity yet.</Typography>
        ) : horizontal ? (
          <Stack direction="row" spacing={2} sx={{ height: '100%' }}>
            {sorted.map((c) => card(c))}
          </Stack>
        ) : (
          <Stack spacing={0.5} divider={<Box sx={{ borderBottom: '1px solid', borderColor: 'divider', mx: 1 }} />}>
            {sorted.map((c) => card(c))}
          </Stack>
        )}
      </Box>

      <Dialog open={!!detail} onClose={() => setDetail(null)} maxWidth="sm" fullWidth>
        {detail && (
          <Box sx={{ p: 3 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
              <Typography variant="caption" color="text.secondary" fontWeight={600}>{formatFull(detail.occurred_at || detail.created_at)}</Typography>
              <IconButton size="small" onClick={() => setDetail(null)} sx={{ mt: -1 }}><CloseIcon fontSize="small" /></IconButton>
            </Stack>
            {detail.status === 'superseded' && <Chip size="small" label="Superseded by a correction" variant="outlined" sx={{ mt: 1 }} />}
            <Typography variant="body1" sx={{ mt: 1.5, whiteSpace: 'pre-wrap', textDecoration: detail.status === 'superseded' ? 'line-through' : 'none' }}>
              {detail.claim}
            </Typography>

            {detail.supersedesClaim && (
              <Box sx={{ mt: 2, p: 1.5, borderLeft: `2px solid ${color}`, bgcolor: 'action.hover', borderRadius: 1 }}>
                <Typography variant="caption" color="text.secondary">Corrected from</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ textDecoration: 'line-through' }}>{detail.supersedesClaim}</Typography>
              </Box>
            )}
            {detail.supersededByClaim && (
              <Box sx={{ mt: 2, p: 1.5, borderLeft: `2px solid ${color}`, bgcolor: 'action.hover', borderRadius: 1 }}>
                <Typography variant="caption" color="text.secondary">Corrected to</Typography>
                <Typography variant="body2">{detail.supersededByClaim}</Typography>
              </Box>
            )}
            {detail.correctionReason && (
              <Box sx={{ mt: 2 }}>
                <Typography variant="caption" color="text.secondary">Correction note</Typography>
                <Typography variant="body2" color="text.secondary">{detail.correctionReason}</Typography>
              </Box>
            )}

            <Box sx={{ mt: 2, pt: 2, borderTop: '1px solid', borderColor: 'divider' }}>
              <Typography variant="caption" color="text.secondary">Source{detail.sourceType ? ` (${detail.sourceType})` : ''}</Typography>
              <Typography variant="body2" color="text.secondary">{detail.sourceTitle || 'Unknown source'}</Typography>
              {detail.sourceExcerpt && (
                <Typography variant="body2" color="text.disabled" sx={{ mt: 0.5, whiteSpace: 'pre-wrap' }}>{detail.sourceExcerpt}</Typography>
              )}
            </Box>

            {detail.status !== 'superseded' && (
              <Button size="small" onClick={() => { onCorrect(detail.id, detail.claim); setDetail(null); }} sx={{ mt: 2, px: 0 }}>
                Correct this claim
              </Button>
            )}
          </Box>
        )}
      </Dialog>
    </Box>
  );
};

export default EntityTimeline;
