import React, { useState, useEffect, useRef } from 'react';
import {
  Box,
  Typography,
  Button,
  IconButton,
  Dialog,
  DialogContent,
  DialogTitle,
  CircularProgress,
  Stack,
  Tooltip,
  Chip,
  Snackbar,
  Alert,
  Paper,
  Divider,
} from '@mui/material';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import ContentPasteIcon from '@mui/icons-material/ContentPaste';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import ZoomOutIcon from '@mui/icons-material/ZoomOut';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import DeleteIcon from '@mui/icons-material/Delete';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import CloseIcon from '@mui/icons-material/Close';
import PanToolIcon from '@mui/icons-material/PanTool';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import DocumentScannerIcon from '@mui/icons-material/DocumentScanner';
import TextFieldsIcon from '@mui/icons-material/TextFields';
import SelectAllIcon from '@mui/icons-material/SelectAll';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import { optimizeImageForOcr } from '../utils/imageOptimizer';

interface LensItem {
  text: string;
  box_2d: [number, number, number, number]; // [ymin, xmin, ymax, xmax] 0-1000
}

interface LensData {
  fullText?: string;
  items?: LensItem[];
}

interface ImageUploaderProps {
  imagePreview: string | null;
  isProcessing: boolean;
  statusMessage: string;
  onImageSelected: (sourceData: string | File | Blob, mimeType: string, filename?: string) => void;
  onClearImage: () => void;
  onExtractTrigger: () => void;
  geminiApiKey?: string;
  onApplyToField?: (fieldName: 'name' | 'cccd' | 'address' | 'contractTypeDesc', text: string) => void;
  dossierFormSlot?: React.ReactNode;
  showFullTextModal?: boolean;
  onCloseFullTextModal?: () => void;
  onOpenFullTextModal?: () => void;
}

export const ImageUploader: React.FC<ImageUploaderProps> = ({
  imagePreview,
  isProcessing,
  statusMessage,
  onImageSelected,
  onClearImage,
  onExtractTrigger,
  geminiApiKey,
  onApplyToField,
  dossierFormSlot,
  showFullTextModal: showFullTextModalProp,
  onCloseFullTextModal,
  onOpenFullTextModal,
}) => {
  const [isDragOver, setIsDragOver] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Zoom & Pan states
  const [scale, setScale] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [isPanMode, setIsPanMode] = useState(false);
  const panStartRef = useRef<{ x: number; y: number; panX: number; panY: number }>({
    x: 0,
    y: 0,
    panX: 0,
    panY: 0,
  });

  // Google Lens States
  const [lensData, setLensData] = useState<LensData | null>(null);
  const [isLensLoading, setIsLensLoading] = useState(false);
  const [showOverlay, setShowOverlay] = useState(true);
  const [selectedText, setSelectedText] = useState<string | null>(null);
  const [internalFullTextModal, setInternalFullTextModal] = useState(false);
  const isFullTextModalOpen = showFullTextModalProp !== undefined ? showFullTextModalProp : internalFullTextModal;

  const handleOpenFullTextModal = () => {
    ensureLensLoaded();
    if (onOpenFullTextModal) onOpenFullTextModal();
    else setInternalFullTextModal(true);
  };

  const handleCloseFullTextModal = () => {
    if (onCloseFullTextModal) onCloseFullTextModal();
    else setInternalFullTextModal(false);
  };

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const modalContainerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const modalImgRef = useRef<HTMLImageElement>(null);

  // Reset zoom and selection state whenever imagePreview changes
  // Note: Google Lens text detection is on-demand to keep primary OCR ultra-fast
  useEffect(() => {
    setScale(1);
    setPan({ x: 0, y: 0 });
    setSelectedText(null);
    setLensData(null);
  }, [imagePreview]);

  // Load Google Lens text on-demand when requested by user
  const ensureLensLoaded = () => {
    if (!lensData && imagePreview && !isLensLoading) {
      runGoogleLensAuto(imagePreview);
    }
  };

  // Mouse wheel zoom listener (passive: false to prevent document scroll)
  useEffect(() => {
    const attachWheelZoom = (el: HTMLElement | null) => {
      if (!el) return () => {};
      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.15 : 0.87;
        setScale((prev) => {
          const next = Math.min(Math.max(Number((prev * factor).toFixed(2)), 1), 6);
          if (next === 1) {
            setPan({ x: 0, y: 0 });
          }
          return next;
        });
      };
      el.addEventListener('wheel', onWheel, { passive: false });
      return () => el.removeEventListener('wheel', onWheel);
    };

    const cleanupMain = attachWheelZoom(containerRef.current);
    const cleanupModal = attachWheelZoom(modalContainerRef.current);

    return () => {
      cleanupMain();
      cleanupModal();
    };
  }, [imagePreview, zoomOpen]);

  // Listen to browser text selection
  useEffect(() => {
    const handleSelectionChange = () => {
      const sel = window.getSelection();
      const text = sel?.toString().trim();
      if (text && text.length > 0) {
        setSelectedText(text);
      }
    };

    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, []);

  // Run Google Lens Text Detection automatically
  const runGoogleLensAuto = async (base64Img: string) => {
    try {
      setIsLensLoading(true);
      const response = await fetch('/api/detect-lens-text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64Img,
          apiKey: geminiApiKey || undefined,
        }),
      });

      const resData = await response.json();
      if (response.ok && resData.success && resData.data) {
        setLensData(resData.data);
      }
    } catch (err: any) {
      console.warn('Auto Lens detection error:', err);
    } finally {
      setIsLensLoading(false);
    }
  };

  const processFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setToastMessage('Vui lòng chọn hoặc dán tệp hình ảnh (.jpg, .png, .webp, .jpeg).');
      return;
    }
    onImageSelected(file, file.type, file.name);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  // Zoom handlers
  const handleZoomIn = () => {
    setScale((prev) => Math.min(Number((prev * 1.25).toFixed(2)), 6));
  };

  const handleZoomOut = () => {
    setScale((prev) => {
      const next = Math.max(Number((prev / 1.25).toFixed(2)), 1);
      if (next === 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  const handleResetZoom = () => {
    setScale(1);
    setPan({ x: 0, y: 0 });
  };

  // Mouse pan handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    if (!imagePreview) return;
    if (isPanMode || e.button === 1 || (scale > 1 && e.shiftKey)) {
      setIsPanning(true);
      panStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        panX: pan.x,
        panY: pan.y,
      };
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isPanning) {
      const dx = e.clientX - panStartRef.current.x;
      const dy = e.clientY - panStartRef.current.y;
      setPan({
        x: panStartRef.current.panX + dx,
        y: panStartRef.current.panY + dy,
      });
    }
  };

  const handleMouseUp = () => {
    setIsPanning(false);
  };

  const handleCopyTextToClipboard = async (textToCopy: string) => {
    if (!textToCopy) return;
    await navigator.clipboard.writeText(textToCopy);
    setToastMessage(`Đã sao chép: "${textToCopy.slice(0, 45)}${textToCopy.length > 45 ? '...' : ''}"`);
  };

  const handleCopyAllLensText = async () => {
    if (lensData?.fullText) {
      await navigator.clipboard.writeText(lensData.fullText);
      setToastMessage('Đã sao chép toàn bộ nội dung tài liệu!');
    } else if (lensData?.items) {
      const allText = lensData.items.map((i) => i.text).join('\n');
      await navigator.clipboard.writeText(allText);
      setToastMessage('Đã sao chép toàn bộ văn bản!');
    }
  };

  // Render Google Lens Text Overlays (delicate, sleek, proportional highlights)
  const renderGoogleLensOverlays = () => {
    if (!showOverlay || !lensData?.items || lensData.items.length === 0) {
      return null;
    }

    return (
      <Box
        sx={{
          position: 'absolute',
          inset: 0,
          pointerEvents: isPanMode ? 'none' : 'auto',
          zIndex: 12,
        }}
      >
        {lensData.items.map((item, index) => {
          const [ymin, xmin, ymax, xmax] = item.box_2d;
          const topPercent = (ymin / 10).toFixed(2);
          const leftPercent = (xmin / 10).toFixed(2);
          const widthPercent = Math.max((xmax - xmin) / 10, 2).toFixed(2);
          const heightPercent = Math.max((ymax - ymin) / 10, 1.4).toFixed(2);

          return (
            <Box
              key={index}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedText(item.text);
              }}
              sx={{
                position: 'absolute',
                top: `${topPercent}%`,
                left: `${leftPercent}%`,
                width: `${widthPercent}%`,
                height: `${heightPercent}%`,
                bgcolor: 'rgba(255, 255, 255, 0.32)',
                borderRadius: '3px',
                display: 'flex',
                alignItems: 'center',
                px: 0.3,
                overflow: 'hidden',
                cursor: 'text',
                userSelect: 'text',
                transition: 'background-color 0.12s ease, box-shadow 0.12s ease',
                '&:hover': {
                  bgcolor: 'rgba(255, 255, 255, 0.65)',
                  boxShadow: '0 0 0 1px #0288D1, 0 1px 4px rgba(2, 136, 209, 0.3)',
                  zIndex: 15,
                },
                '&::selection, & *::selection': {
                  bgcolor: '#1A73E8',
                  color: '#FFFFFF',
                },
              }}
            >
              <Typography
                component="span"
                sx={{
                  color: 'rgba(15, 23, 42, 0.88)',
                  fontSize: 'clamp(7.5px, 0.85vw, 11px)',
                  lineHeight: 1,
                  fontWeight: 500,
                  fontFamily: 'Inter, sans-serif',
                  whiteSpace: 'nowrap',
                  textOverflow: 'ellipsis',
                  overflow: 'hidden',
                  width: '100%',
                  userSelect: 'text',
                  letterSpacing: '-0.2px',
                }}
              >
                {item.text}
              </Typography>
            </Box>
          );
        })}
      </Box>
    );
  };

  // Google Lens Floating Action Bar when text is selected/highlighted
  const renderGoogleLensFloatingActions = () => {
    if (!selectedText) return null;

    return (
      <Paper
        elevation={8}
        sx={{
          position: 'absolute',
          bottom: 16,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 35,
          bgcolor: 'rgba(15, 23, 42, 0.95)',
          backdropFilter: 'blur(8px)',
          color: '#FFFFFF',
          p: 1.25,
          borderRadius: 2.5,
          border: '1px solid #38BDF8',
          boxShadow: '0 10px 28px rgba(0, 0, 0, 0.5)',
          maxWidth: '92%',
          minWidth: 260,
        }}
      >
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.75 }}>
          <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
            <DocumentScannerIcon sx={{ fontSize: 16, color: '#38BDF8' }} />
            <Typography variant="caption" sx={{ fontWeight: 700, color: '#BAE6FD' }}>
              Văn bản đã bôi đen:
            </Typography>
          </Stack>
          <IconButton size="small" onClick={() => setSelectedText(null)} sx={{ color: '#94A3B8', p: 0.25 }}>
            <CloseIcon sx={{ fontSize: 16 }} />
          </IconButton>
        </Box>

        <Box
          sx={{
            bgcolor: 'rgba(255, 255, 255, 0.08)',
            p: 0.75,
            borderRadius: 1.5,
            fontSize: '0.8rem',
            fontFamily: "'Inter', sans-serif",
            maxHeight: 55,
            overflowY: 'auto',
            color: '#E0F2FE',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            wordBreak: 'break-word',
            mb: 1,
          }}
        >
          {selectedText}
        </Box>

        <Stack direction="row" spacing={0.75} sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
          <Button
            size="small"
            variant="contained"
            startIcon={<ContentCopyIcon sx={{ fontSize: 14 }} />}
            onClick={() => handleCopyTextToClipboard(selectedText)}
            sx={{
              bgcolor: '#0288D1',
              fontWeight: 700,
              fontSize: '0.75rem',
              textTransform: 'none',
              borderRadius: 1.5,
              py: 0.35,
              '&:hover': { bgcolor: '#0277BD' },
            }}
          >
            Sao chép
          </Button>

          {onApplyToField && (
            <>
              <Chip
                size="small"
                label="+ Họ tên"
                onClick={() => {
                  onApplyToField('name', selectedText);
                  setToastMessage('Đã điền vào ô Họ tên!');
                }}
                sx={{ bgcolor: '#0369A1', color: '#FFFFFF', fontWeight: 600, fontSize: '0.7rem', cursor: 'pointer', height: 24 }}
              />
              <Chip
                size="small"
                label="+ CCCD/MST"
                onClick={() => {
                  onApplyToField('cccd', selectedText);
                  setToastMessage('Đã điền vào ô CCCD/MST!');
                }}
                sx={{ bgcolor: '#0369A1', color: '#FFFFFF', fontWeight: 600, fontSize: '0.7rem', cursor: 'pointer', height: 24 }}
              />
              <Chip
                size="small"
                label="+ Địa chỉ"
                onClick={() => {
                  onApplyToField('address', selectedText);
                  setToastMessage('Đã điền vào ô Địa chỉ!');
                }}
                sx={{ bgcolor: '#0369A1', color: '#FFFFFF', fontWeight: 600, fontSize: '0.7rem', cursor: 'pointer', height: 24 }}
              />
              <Chip
                size="small"
                label="+ Tên hàng hóa"
                onClick={() => {
                  onApplyToField('contractTypeDesc', selectedText);
                  setToastMessage('Đã điền vào ô Tên hàng hóa!');
                }}
                sx={{ bgcolor: '#0369A1', color: '#FFFFFF', fontWeight: 600, fontSize: '0.7rem', cursor: 'pointer', height: 24 }}
              />
            </>
          )}
        </Stack>
      </Paper>
    );
  };

  return (
    <Box>
      {/* Hidden File Input */}
      <input
        type="file"
        ref={fileInputRef}
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          if (e.target.files && e.target.files[0]) {
            processFile(e.target.files[0]);
          }
        }}
      />

      {/* Drop / Paste Area */}
      {!imagePreview ? (
        <Box
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onClick={() => fileInputRef.current?.click()}
          sx={{
            border: '2px dashed',
            borderColor: isDragOver ? '#0288D1' : '#93C5FD',
            bgcolor: isDragOver ? '#E0F2FE' : '#F0F9FF',
            borderRadius: 3,
            p: 4,
            minHeight: { xs: 320, md: 440, lg: 510 },
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'center',
            textAlign: 'center',
            cursor: 'pointer',
            transition: 'all 0.2s ease',
            position: 'relative',
            '&:hover': {
              borderColor: '#0288D1',
              bgcolor: '#E0F2FE',
            },
          }}
        >
          <Box
            sx={{
              width: 52,
              height: 52,
              borderRadius: '50%',
              bgcolor: '#FFFFFF',
              color: '#0288D1',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              mx: 'auto',
              mb: 1.5,
              boxShadow: '0 2px 8px rgba(2, 136, 209, 0.15)',
            }}
          >
            <ContentPasteIcon sx={{ fontSize: 26 }} />
          </Box>

          <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#0F172A', mb: 0.5 }}>
            Dán ảnh hồ sơ (Ctrl + V) hoặc Kéo thả vào đây
          </Typography>

          <Typography variant="body2" sx={{ color: '#64748B', mb: 2, fontSize: '0.82rem' }}>
            Hỗ trợ ảnh Chụp/Scan Hợp đồng công chứng, Giấy chứng nhận QSDĐ, Căn cước công dân (CCCD)
          </Typography>

          <Button
            variant="contained"
            size="small"
            startIcon={<CloudUploadIcon />}
            onClick={(e) => {
              e.stopPropagation();
              fileInputRef.current?.click();
            }}
            sx={{
              bgcolor: '#0288D1',
              textTransform: 'none',
              fontWeight: 600,
              borderRadius: 2,
              px: 2.5,
              py: 0.75,
              '&:hover': { bgcolor: '#0277BD' },
            }}
          >
            Tải ảnh từ máy tính
          </Button>
        </Box>
      ) : (
        /* Image Preview Box with Google Lens Overlays & Controls */
        <Box
          sx={{
            border: '1px solid #BAE6FD',
            borderRadius: 3,
            bgcolor: '#F8FAFC',
            p: 1.5,
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {/* Header Controls: Google Lens indicator & Zoom tools */}
          <Box
            sx={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              mb: 1,
              pb: 1,
              borderBottom: '1px solid #E2E8F0',
              flexWrap: 'wrap',
              gap: 1,
            }}
          >
            {/* Google Lens active indicator */}
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Chip
                icon={<DocumentScannerIcon sx={{ fontSize: '15px !important', color: '#0288D1' }} />}
                label={isLensLoading ? 'Google Lens đang quét chữ...' : 'Google Lens: Bôi đen chữ trực tiếp'}
                size="small"
                sx={{
                  bgcolor: '#F0F9FF',
                  color: '#0369A1',
                  fontWeight: 700,
                  fontSize: '0.75rem',
                  border: '1px solid #BAE6FD',
                  height: 26,
                }}
              />

              <Tooltip title={showOverlay ? 'Ẩn lớp phủ chữ' : 'Hiện lớp phủ chữ'}>
                <IconButton
                  size="small"
                  onClick={() => setShowOverlay(!showOverlay)}
                  sx={{ color: showOverlay ? '#0288D1' : '#94A3B8' }}
                >
                  {showOverlay ? <VisibilityIcon fontSize="small" /> : <VisibilityOffIcon fontSize="small" />}
                </IconButton>
              </Tooltip>

              <Tooltip title="Bật/Tắt chế độ kéo di chuyển ảnh">
                <Button
                  size="small"
                  variant={isPanMode ? 'contained' : 'outlined'}
                  startIcon={<PanToolIcon sx={{ fontSize: 14 }} />}
                  onClick={() => setIsPanMode(!isPanMode)}
                  sx={{
                    textTransform: 'none',
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    borderRadius: 1.5,
                    bgcolor: isPanMode ? '#0288D1' : '#FFFFFF',
                    color: isPanMode ? '#FFFFFF' : '#334155',
                    borderColor: '#CBD5E1',
                    py: 0.25,
                    height: 26,
                  }}
                >
                  Di chuyển
                </Button>
              </Tooltip>
            </Stack>

            {/* Zoom In/Out & Reset Tools */}
            <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
              <Tooltip title="Thu nhỏ ảnh">
                <IconButton size="small" onClick={handleZoomOut} disabled={scale <= 1}>
                  <ZoomOutIcon fontSize="small" />
                </IconButton>
              </Tooltip>

              <Tooltip title="Nhấp để đặt lại 100%">
                <Chip
                  size="small"
                  label={`${Math.round(scale * 100)}%`}
                  onClick={handleResetZoom}
                  clickable
                  sx={{
                    fontWeight: 700,
                    fontSize: '0.72rem',
                    height: 24,
                    bgcolor: scale > 1 ? '#E0F2FE' : '#F1F5F9',
                    color: scale > 1 ? '#0288D1' : '#475569',
                  }}
                />
              </Tooltip>

              <Tooltip title="Phóng to ảnh (hoặc dùng cuộn chuột)">
                <IconButton size="small" onClick={handleZoomIn} disabled={scale >= 6}>
                  <ZoomInIcon fontSize="small" />
                </IconButton>
              </Tooltip>

              {scale > 1 && (
                <Tooltip title="Đặt lại góc nhìn">
                  <IconButton size="small" onClick={handleResetZoom}>
                    <RestartAltIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              )}
            </Stack>
          </Box>

          {/* Main Interactive Zoomable Container */}
          <Box
            ref={containerRef}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            sx={{
              height: { xs: 320, md: 430, lg: 490 },
              bgcolor: '#0F172A',
              borderRadius: 2,
              overflow: 'hidden',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              position: 'relative',
              cursor: isPanMode ? (isPanning ? 'grabbing' : 'grab') : 'text',
              userSelect: 'text',
            }}
          >
            {/* Informational banner overlay */}
            <Box
              sx={{
                position: 'absolute',
                top: 8,
                left: 8,
                zIndex: 20,
                bgcolor: 'rgba(15, 23, 42, 0.85)',
                color: '#BAE6FD',
                px: 1.25,
                py: 0.35,
                borderRadius: 1.5,
                fontSize: '0.72rem',
                fontWeight: 600,
                backdropFilter: 'blur(4px)',
                pointerEvents: 'none',
                display: 'flex',
                alignItems: 'center',
                gap: 0.5,
              }}
            >
              <DocumentScannerIcon sx={{ fontSize: 14, color: '#38BDF8' }} />
              Dùng chuột bôi đen chữ trên ảnh để sao chép • Cuộn chuột để Phóng to
            </Box>

            {/* Google Lens Loading pill */}
            {isLensLoading && (
              <Box
                sx={{
                  position: 'absolute',
                  top: 10,
                  right: 50,
                  zIndex: 25,
                  bgcolor: 'rgba(15, 23, 42, 0.85)',
                  px: 1.5,
                  py: 0.5,
                  borderRadius: 2,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1,
                  border: '1px solid #38BDF8',
                }}
              >
                <CircularProgress size={14} sx={{ color: '#38BDF8' }} />
                <Typography variant="caption" sx={{ color: '#BAE6FD', fontWeight: 600 }}>
                  Đang quét chữ Google Lens...
                </Typography>
              </Box>
            )}

            {/* Transformed Image & Overlays layer */}
            <Box
              sx={{
                position: 'relative',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                maxWidth: '100%',
                maxHeight: '100%',
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
                transformOrigin: 'center center',
                transition: isPanning ? 'none' : 'transform 0.12s ease-out',
              }}
            >
              <img
                ref={imgRef}
                src={imagePreview}
                alt="Hồ sơ công chứng preview"
                draggable={false}
                style={{
                  maxWidth: '100%',
                  maxHeight: '490px',
                  objectFit: 'contain',
                  display: 'block',
                  pointerEvents: isPanMode ? 'none' : 'auto',
                }}
              />

              {/* Google Lens Delicate Overlays */}
              {renderGoogleLensOverlays()}
            </Box>

            {/* Floating Selected Text Action Bar */}
            {renderGoogleLensFloatingActions()}

            {/* Hover actions: Fullscreen & Clear */}
            <Box
              sx={{
                position: 'absolute',
                top: 8,
                right: 8,
                display: 'flex',
                gap: 1,
                bgcolor: 'rgba(15, 23, 42, 0.75)',
                borderRadius: 2,
                p: 0.5,
                backdropFilter: 'blur(4px)',
                zIndex: 20,
              }}
            >
              <Tooltip title="Mở rộng toàn màn hình để soi chiếu chi tiết hơn">
                <IconButton
                  size="small"
                  onClick={() => setZoomOpen(true)}
                  sx={{ color: '#FFFFFF', '&:hover': { bgcolor: 'rgba(255,255,255,0.2)' } }}
                >
                  <ZoomInIcon fontSize="small" />
                </IconButton>
              </Tooltip>
              <Tooltip title="Xóa ảnh & Chọn lại">
                <IconButton
                  size="small"
                  onClick={onClearImage}
                  sx={{ color: '#FCA5A5', '&:hover': { bgcolor: 'rgba(239, 68, 68, 0.2)' } }}
                >
                  <DeleteIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            </Box>

            {/* Global Dossier Extraction Processing Overlay */}
            {isProcessing && (
              <Box
                sx={{
                  position: 'absolute',
                  inset: 0,
                  bgcolor: 'rgba(15, 23, 42, 0.85)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#FFFFFF',
                  p: 2,
                  zIndex: 30,
                }}
              >
                <CircularProgress size={40} sx={{ color: '#38BDF8', mb: 1.5 }} />
                <Typography variant="body2" sx={{ fontWeight: 600, color: '#BAE6FD', textAlign: 'center' }}>
                  {statusMessage || 'AI Gemini Vision đang xử lý hồ sơ...'}
                </Typography>
              </Box>
            )}
          </Box>

          {/* Action buttons below thumbnail */}
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 1.5, flexWrap: 'wrap', gap: 1 }}>
            <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
              <Button
                size="small"
                variant="text"
                onClick={() => fileInputRef.current?.click()}
                sx={{ textTransform: 'none', color: '#0288D1', fontWeight: 600, fontSize: '0.8rem' }}
              >
                Đổi ảnh
              </Button>

              <Button
                size="small"
                variant="outlined"
                startIcon={<ZoomInIcon sx={{ fontSize: '15px !important' }} />}
                onClick={() => {
                  ensureLensLoaded();
                  setZoomOpen(true);
                }}
                sx={{
                  textTransform: 'none',
                  fontWeight: 600,
                  fontSize: '0.8rem',
                  borderColor: '#CBD5E1',
                  color: '#334155',
                  borderRadius: 1.5,
                }}
              >
                Phóng to toàn cảnh
              </Button>

              <Button
                size="small"
                variant="text"
                startIcon={isLensLoading ? <CircularProgress size={14} sx={{ color: '#0288D1' }} /> : <TextFieldsIcon sx={{ fontSize: '15px !important' }} />}
                onClick={handleOpenFullTextModal}
                disabled={isLensLoading}
                sx={{
                  textTransform: 'none',
                  fontWeight: 600,
                  fontSize: '0.8rem',
                  color: '#0288D1',
                }}
              >
                {isLensLoading ? 'Đang đọc chữ...' : (lensData ? 'Xem văn bản thuần' : 'Soi chữ Lens')}
              </Button>

              {lensData && (
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<SelectAllIcon sx={{ fontSize: '15px !important' }} />}
                  onClick={handleCopyAllLensText}
                  sx={{
                    textTransform: 'none',
                    fontWeight: 600,
                    fontSize: '0.8rem',
                    borderColor: '#BAE6FD',
                    color: '#0288D1',
                    borderRadius: 1.5,
                  }}
                >
                  Sao chép tất cả chữ
                </Button>
              )}
            </Box>

            <Button
              size="small"
              variant="contained"
              startIcon={<AutoAwesomeIcon />}
              onClick={onExtractTrigger}
              disabled={isProcessing}
              sx={{
                bgcolor: '#0288D1',
                textTransform: 'none',
                fontWeight: 600,
                fontSize: '0.82rem',
                borderRadius: 2,
                '&:hover': { bgcolor: '#0277BD' },
              }}
            >
              Bóc tách lại hợp đồng
            </Button>
          </Box>
        </Box>
      )}

      {/* Fullscreen Interactive Zoom & Selection Modal */}
      <Dialog
        open={zoomOpen}
        onClose={() => setZoomOpen(false)}
        maxWidth="lg"
        fullWidth
        slotProps={{
          paper: {
            sx: {
              borderRadius: 3,
              bgcolor: '#0F172A',
              p: 1.5,
              minHeight: '85vh',
            },
          },
        }}
      >
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', px: 1, pb: 1, borderBottom: '1px solid #1E293B' }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Typography variant="subtitle2" sx={{ color: '#F8FAFC', fontWeight: 700 }}>
              Google Lens: Soi chiếu & Bôi đen văn bản
            </Typography>
            <Chip
              size="small"
              label={`Thu phóng: ${Math.round(scale * 100)}%`}
              sx={{ bgcolor: '#0288D1', color: '#FFFFFF', fontWeight: 600, fontSize: '0.7rem' }}
            />
          </Stack>

          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Button
              size="small"
              variant={isPanMode ? 'contained' : 'outlined'}
              startIcon={<PanToolIcon sx={{ fontSize: 14 }} />}
              onClick={() => setIsPanMode(!isPanMode)}
              sx={{ textTransform: 'none', fontSize: '0.75rem', fontWeight: 600, borderRadius: 1.5 }}
            >
              Di chuyển
            </Button>
            <IconButton size="small" onClick={handleZoomOut} sx={{ color: '#FFFFFF' }}>
              <ZoomOutIcon />
            </IconButton>
            <IconButton size="small" onClick={handleZoomIn} sx={{ color: '#FFFFFF' }}>
              <ZoomInIcon />
            </IconButton>
            <IconButton size="small" onClick={handleResetZoom} sx={{ color: '#94A3B8' }}>
              <RestartAltIcon />
            </IconButton>
            <Divider orientation="vertical" flexItem sx={{ borderColor: '#334155', mx: 0.5 }} />
            <IconButton onClick={() => setZoomOpen(false)} sx={{ color: '#FFFFFF' }}>
              <CloseIcon />
            </IconButton>
          </Stack>
        </Box>

        <DialogContent
          ref={modalContainerRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            p: 1,
            height: '75vh',
            overflow: 'hidden',
            position: 'relative',
            cursor: isPanMode ? (isPanning ? 'grabbing' : 'grab') : 'text',
            userSelect: 'text',
          }}
        >
          {imagePreview && (
            <Box
              sx={{
                position: 'relative',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
                transformOrigin: 'center center',
                transition: isPanning ? 'none' : 'transform 0.12s ease-out',
              }}
            >
              <img
                ref={modalImgRef}
                src={imagePreview}
                alt="Zoomed document"
                draggable={false}
                style={{
                  maxWidth: '100%',
                  maxHeight: '72vh',
                  objectFit: 'contain',
                  pointerEvents: isPanMode ? 'none' : 'auto',
                }}
              />
              {renderGoogleLensOverlays()}
            </Box>
          )}

          {renderGoogleLensFloatingActions()}
        </DialogContent>
      </Dialog>

      {/* Full Document Text & Side-by-Side Dossier Form Dialog */}
      <Dialog
        open={isFullTextModalOpen}
        onClose={handleCloseFullTextModal}
        maxWidth="xl"
        fullWidth
        slotProps={{
          paper: {
            sx: {
              borderRadius: 3,
              maxHeight: '94vh',
              bgcolor: '#F8FAFC',
            },
          },
        }}
      >
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', pb: 1.5, borderBottom: '1px solid #E2E8F0', bgcolor: '#FFFFFF' }}>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
            <DocumentScannerIcon sx={{ color: '#0288D1', fontSize: 24 }} />
            <Box>
              <Typography variant="h6" sx={{ fontWeight: 700, fontSize: '1.05rem', color: '#0F172A' }}>
                Soi chiếu văn bản & Nhập liệu hóa đơn song song
              </Typography>
              <Typography variant="caption" sx={{ color: '#64748B' }}>
                Bôi đen hoặc bấm các nút điền nhanh ở cột trái để tự động đưa dữ liệu qua mục số 1 ở cột phải
              </Typography>
            </Box>
          </Stack>
          <IconButton onClick={handleCloseFullTextModal}>
            <CloseIcon />
          </IconButton>
        </DialogTitle>

        <DialogContent sx={{ p: 2.5 }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1.1fr 0.9fr' }, gap: 3 }}>
            {/* Left Column: Recognized Document Text */}
            <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5, flexWrap: 'wrap', gap: 1 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#0288D1' }}>
                  1. Toàn bộ văn bản nhận diện được (Google Lens):
                </Typography>
                <Button
                  variant="outlined"
                  size="small"
                  startIcon={<ContentCopyIcon sx={{ fontSize: 14 }} />}
                  onClick={handleCopyAllLensText}
                  sx={{
                    bgcolor: '#FFFFFF',
                    color: '#0288D1',
                    borderColor: '#BAE6FD',
                    textTransform: 'none',
                    fontWeight: 600,
                    fontSize: '0.75rem',
                    borderRadius: 1.5,
                  }}
                >
                  Sao chép toàn bộ văn bản
                </Button>
              </Box>

              {/* Line by line list with quick fill chips */}
              <Box
                sx={{
                  bgcolor: '#FFFFFF',
                  borderRadius: 2,
                  border: '1px solid #E2E8F0',
                  p: 1.5,
                  maxHeight: '70vh',
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 1,
                }}
              >
                <Box
                  sx={{
                    bgcolor: '#FFFFFF',
                    borderRadius: 2,
                    border: '1px solid #E2E8F0',
                    p: 2,
                    maxHeight: '70vh',
                    overflowY: 'auto',
                  }}
                >
                  <Typography
                    variant="body2"
                    component="pre"
                    sx={{
                      color: '#0F172A',
                      fontFamily: "'Inter', sans-serif",
                      fontSize: '0.88rem',
                      fontWeight: 500,
                      userSelect: 'text',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      lineHeight: 1.6,
                      m: 0,
                    }}
                  >
                    {lensData?.fullText || (lensData?.items ? lensData.items.map((i) => i.text).join('\n') : 'Đang nhận diện văn bản từ tài liệu...') }
                  </Typography>
                </Box>
              </Box>
            </Box>

            {/* Right Column: Dossier Form (Mục số 1 bên phải) */}
            <Box sx={{ display: 'flex', flexDirection: 'column' }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#0F172A', mb: 1.5 }}>
                2. Mục số 1: Nhập thông tin hồ sơ & Hóa đơn:
              </Typography>

              <Box sx={{ maxHeight: '70vh', overflowY: 'auto', pr: 0.5 }}>
                {dossierFormSlot}
              </Box>
            </Box>
          </Box>
        </DialogContent>
      </Dialog>

      {/* Feedback Toast / Snackbar */}
      <Snackbar
        open={Boolean(toastMessage)}
        autoHideDuration={4000}
        onClose={() => setToastMessage(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          onClose={() => setToastMessage(null)}
          severity="success"
          icon={<CheckCircleIcon fontSize="inherit" />}
          sx={{ width: '100%', bgcolor: '#065F46', color: '#FFFFFF', fontWeight: 600 }}
        >
          {toastMessage}
        </Alert>
      </Snackbar>
    </Box>
  );
};
