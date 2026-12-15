import React from 'react';
import {
  Box,
  Typography,
  Chip,
  Button,
  Stack,
} from '@mui/material';
import AssignmentIcon from '@mui/icons-material/Assignment';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import KeyIcon from '@mui/icons-material/Key';
import MenuBookIcon from '@mui/icons-material/MenuBook';

interface HeaderProps {
  onOpenPreview: () => void;
  itemCount: number;
  onOpenGeminiKeyDialog: () => void;
  hasCustomKey: boolean;
  onOpenUserGuide: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  onOpenPreview,
  itemCount,
  onOpenGeminiKeyDialog,
  hasCustomKey,
  onOpenUserGuide,
}) => {
  return (
    <Box
      sx={{
        bgcolor: '#FFFFFF',
        borderBottom: '1px solid #E2E8F0',
        py: 2,
        px: { xs: 2, md: 4 },
      }}
    >
      <Box
        sx={{
          display: 'flex',
          flexDirection: { xs: 'column', md: 'row' },
          justifyContent: 'space-between',
          alignItems: { xs: 'flex-start', md: 'center' },
          gap: 2,
        }}
      >
        {/* Left branding */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <Box
            sx={{
              width: 40,
              height: 40,
              borderRadius: 2,
              bgcolor: '#0F172A',
              color: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <AssignmentIcon sx={{ fontSize: 22 }} />
          </Box>
          <Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
              <Typography
                variant="h6"
                sx={{
                  fontWeight: 800,
                  color: '#0F172A',
                  fontSize: { xs: '1rem', md: '1.1rem' },
                  letterSpacing: '-0.01em',
                }}
              >
                VĂN PHÒNG CÔNG CHỨNG • XUẤT HÓA ĐƠN MISA
              </Typography>
              <Chip
                size="small"
                icon={<AutoAwesomeIcon sx={{ fontSize: '13px !important', color: '#0F172A' }} />}
                label="AI Gemini Vision OCR"
                sx={{
                  bgcolor: '#F1F5F9',
                  color: '#0F172A',
                  fontWeight: 600,
                  fontSize: '0.72rem',
                  border: '1px solid #E2E8F0',
                  height: 22,
                }}
              />
            </Box>
            <Typography variant="body2" sx={{ color: '#64748B', mt: 0.25, fontSize: '0.8rem' }}>
              Bóc tách hợp đồng & CCCD tự động • Nhập khẩu tệp Excel MISA meInvoice / MISA SME
            </Typography>
          </Box>
        </Box>

        {/* Right action buttons */}
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <Button
            size="small"
            variant="outlined"
            onClick={onOpenUserGuide}
            startIcon={<MenuBookIcon sx={{ fontSize: '15px !important', color: '#0F172A' }} />}
            sx={{
              textTransform: 'none',
              fontWeight: 600,
              fontSize: '0.82rem',
              borderRadius: 1.75,
              bgcolor: '#FAFAFA',
              color: '#0F172A',
              borderColor: '#E2E8F0',
              boxShadow: 'none',
              '&:hover': {
                bgcolor: '#F1F5F9',
                borderColor: '#0F172A',
              },
            }}
          >
            Hướng dẫn sử dụng & MISA
          </Button>

          <Button
            size="small"
            variant="contained"
            onClick={onOpenGeminiKeyDialog}
            startIcon={<KeyIcon sx={{ fontSize: '15px !important' }} />}
            sx={{
              textTransform: 'none',
              fontWeight: 700,
              fontSize: '0.82rem',
              borderRadius: 1.75,
              bgcolor: hasCustomKey ? '#0F172A' : '#D97706',
              color: '#FFFFFF',
              boxShadow: 'none',
              '&:hover': {
                bgcolor: hasCustomKey ? '#1E293B' : '#B45309',
              },
            }}
          >
            {hasCustomKey ? 'Gemini Key: Đã kích hoạt' : '⚠️ Bắt buộc: Nhập Gemini Key'}
          </Button>
        </Stack>
      </Box>
    </Box>
  );
};
