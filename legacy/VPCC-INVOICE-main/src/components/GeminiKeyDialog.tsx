import React, { useState } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  TextField,
  Typography,
  Box,
  Alert,
  IconButton,
  InputAdornment,
  Link,
  CircularProgress,
} from '@mui/material';
import KeyIcon from '@mui/icons-material/Key';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import LockIcon from '@mui/icons-material/Lock';

interface GeminiKeyDialogProps {
  open: boolean;
  onClose: () => void;
  apiKey: string;
  onSaveKey: (newKey: string) => void;
  isRequired?: boolean;
}

export const GeminiKeyDialog: React.FC<GeminiKeyDialogProps> = ({
  open,
  onClose,
  apiKey,
  onSaveKey,
  isRequired = false,
}) => {
  const [currentKey, setCurrentKey] = useState(apiKey);
  const [showKey, setShowKey] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const isMandatory = isRequired || !apiKey.trim();

  // Sync state when opened
  React.useEffect(() => {
    setCurrentKey(apiKey);
    setTestResult(null);
    setValidationError(null);
  }, [open, apiKey]);

  const handleTestKey = async () => {
    if (!currentKey.trim()) {
      setTestResult({ success: false, message: 'Vui lòng nhập API Key để kiểm tra.' });
      return;
    }
    setIsTesting(true);
    setTestResult(null);
    setValidationError(null);

    try {
      const response = await fetch('/api/validate-gemini-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: currentKey.trim() }),
      });
      const data = await response.json();
      if (data.success) {
        setTestResult({ success: true, message: 'Kết nối thành công! Gemini API Key hoạt động tốt.' });
      } else {
        setTestResult({ success: false, message: data.error || 'API Key không hợp lệ.' });
      }
    } catch (err: any) {
      setTestResult({ success: false, message: 'Lỗi kết nối: ' + err.message });
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = () => {
    const trimmed = currentKey.trim();
    if (!trimmed) {
      setValidationError('Vui lòng nhập API Key hợp lệ để tiếp tục.');
      return;
    }
    setValidationError(null);
    onSaveKey(trimmed);
    onClose();
  };

  const handleClear = () => {
    setCurrentKey('');
    onSaveKey('');
    setTestResult({ success: true, message: 'Đã xóa API Key cá nhân.' });
  };

  return (
    <Dialog
      open={open}
      onClose={(event, reason) => {
        // If mandatory and no key exists, prevent closing via backdrop or escape
        if (isMandatory && !apiKey.trim()) {
          if (reason === 'backdropClick' || reason === 'escapeKeyDown') {
            setValidationError('Yêu cầu bắt buộc: Vui lòng nhập và lưu API Key Gemini trước khi tiếp tục.');
            return;
          }
        }
        onClose();
      }}
      maxWidth="sm"
      fullWidth
      slotProps={{ paper: { sx: { borderRadius: 3 } } }}
    >
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5, pb: 1, borderBottom: '1px solid #E2E8F0' }}>
        <Box
          sx={{
            width: 42,
            height: 42,
            borderRadius: 2,
            bgcolor: isMandatory ? '#FEF3C7' : '#E0F2FE',
            color: isMandatory ? '#D97706' : '#0288D1',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {isMandatory ? <LockIcon /> : <KeyIcon />}
        </Box>
        <Box>
          <Typography variant="h6" sx={{ fontWeight: 800, fontSize: '1.15rem', color: '#0F172A' }}>
            {isMandatory ? 'Cấu Hình Gemini API Key (Bắt Buộc)' : 'Cấu Hình Gemini API Key'}
          </Typography>
          <Typography variant="caption" sx={{ color: '#64748B' }}>
            {isMandatory
              ? 'Yêu cầu nhập khóa cá nhân để kích hoạt các tính năng bóc tách OCR AI'
              : 'Quản lý hoặc thay đổi khóa Gemini API cá nhân'}
          </Typography>
        </Box>
      </DialogTitle>

      <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 2.5, py: 2.5 }}>
        {isMandatory ? (
          <Alert severity="warning" icon={<LockIcon />} sx={{ bgcolor: '#FFFBEB', color: '#92400E', borderColor: '#FCD34D' }}>
            <Typography variant="body2" sx={{ fontSize: '0.84rem', fontWeight: 600, lineHeight: 1.5 }}>
              ⚠️ Ràng buộc hệ thống: Bạn cần nhập và lưu Gemini API Key trước khi sử dụng ứng dụng bóc tách hóa đơn công chứng.
            </Typography>
          </Alert>
        ) : (
          <Alert severity="info" sx={{ py: 0.75 }}>
            <Typography variant="body2" sx={{ fontSize: '0.82rem' }}>
              Khóa API được lưu an toàn trực tiếp trên trình duyệt máy tính của bạn (Local Storage) và không bị chia sẻ lên máy chủ người khác.
            </Typography>
          </Alert>
        )}

        {validationError && (
          <Alert severity="error" onClose={() => setValidationError(null)} sx={{ py: 0.5 }}>
            <Typography variant="body2" sx={{ fontWeight: 600, fontSize: '0.82rem' }}>
              {validationError}
            </Typography>
          </Alert>
        )}

        <Box>
          <TextField
            label="Gemini API Key"
            type={showKey ? 'text' : 'password'}
            size="small"
            fullWidth
            required
            autoFocus={isMandatory}
            value={currentKey}
            onChange={(e) => {
              setCurrentKey(e.target.value);
              if (e.target.value.trim()) setValidationError(null);
            }}
            placeholder="AIzaSy..."
            slotProps={{
              input: {
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton size="small" onClick={() => setShowKey(!showKey)} edge="end">
                      {showKey ? <VisibilityOffIcon fontSize="small" /> : <VisibilityIcon fontSize="small" />}
                    </IconButton>
                  </InputAdornment>
                ),
              },
            }}
          />
          <Typography variant="caption" sx={{ color: '#64748B', display: 'block', mt: 1, fontSize: '0.8rem' }}>
            💡 Chưa có API Key? Bạn có thể đăng ký và lấy miễn phí 100% tại:{' '}
            <Link
              href="https://aistudio.google.com/app/apikey"
              target="_blank"
              rel="noopener noreferrer"
              sx={{ fontWeight: 700, color: '#0288D1', textDecoration: 'underline' }}
            >
              Google AI Studio Get API Key
            </Link>
          </Typography>
        </Box>

        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
          <Button
            variant="outlined"
            size="small"
            onClick={handleTestKey}
            disabled={isTesting || !currentKey.trim()}
            sx={{ textTransform: 'none', fontWeight: 600, borderRadius: 1.5 }}
          >
            {isTesting ? <CircularProgress size={16} sx={{ mr: 1 }} /> : null}
            {isTesting ? 'Đang kiểm tra...' : 'Kiểm tra API Key'}
          </Button>

          {currentKey && !isMandatory && (
            <Button
              variant="text"
              size="small"
              color="error"
              onClick={handleClear}
              sx={{ textTransform: 'none', fontWeight: 600 }}
            >
              Xóa khóa đã lưu
            </Button>
          )}
        </Box>

        {testResult && (
          <Alert
            severity={testResult.success ? 'success' : 'error'}
            icon={testResult.success ? <CheckCircleIcon fontSize="inherit" /> : undefined}
            sx={{ py: 0.5 }}
          >
            <Typography variant="body2" sx={{ fontWeight: 600, fontSize: '0.82rem' }}>
              {testResult.message}
            </Typography>
          </Alert>
        )}
      </DialogContent>

      <DialogActions sx={{ px: 3, py: 2, bgcolor: '#F8FAFC', justifyContent: isMandatory && !apiKey.trim() ? 'flex-end' : 'space-between' }}>
        {(!isMandatory || Boolean(apiKey.trim())) && (
          <Button onClick={onClose} sx={{ textTransform: 'none', color: '#64748B', fontWeight: 600 }}>
            Hủy bỏ / Đóng
          </Button>
        )}
        <Button
          variant="contained"
          onClick={handleSave}
          disabled={!currentKey.trim()}
          sx={{
            bgcolor: '#0288D1',
            textTransform: 'none',
            fontWeight: 700,
            borderRadius: 2,
            px: 3,
            boxShadow: 'none',
            '&:hover': { bgcolor: '#0277BD' },
          }}
        >
          {isMandatory ? 'Lưu Khóa & Kích Hoạt Hệ Thống' : 'Lưu Khóa API'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
