import React, { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Button,
  IconButton,
  Chip,
  TextField,
  InputAdornment,
  Tooltip,
  Stack,
  Card,
  CardContent,
  Checkbox,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from '@mui/material';
import FileDownloadIcon from '@mui/icons-material/FileDownload';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import SearchIcon from '@mui/icons-material/Search';
import TableViewIcon from '@mui/icons-material/TableView';
import LayersIcon from '@mui/icons-material/Layers';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import { InvoiceItem } from '../types';
import { formatVND, calculateVAT, getTodayFormatted } from '../utils/formatters';

interface InvoiceQueueTableProps {
  items: InvoiceItem[];
  onEdit: (item: InvoiceItem) => void;
  onDelete: (id: string) => void;
  onDeleteMultiple?: (ids: string[]) => void;
  onDuplicate: (item: InvoiceItem) => void;
  onClearAll: () => void;
  onExportExcel: (itemsToExport?: InvoiceItem[]) => void;
  onOpenPreview: (itemsToPreview?: InvoiceItem[]) => void;
  onOpenUserGuide?: () => void;
}

export const InvoiceQueueTable: React.FC<InvoiceQueueTableProps> = ({
  items,
  onEdit,
  onDelete,
  onDeleteMultiple,
  onDuplicate,
  onClearAll,
  onExportExcel,
  onOpenPreview,
  onOpenUserGuide,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [showTwoLineMode, setShowTwoLineMode] = useState(false);
  const [openDeleteMultipleDialog, setOpenDeleteMultipleDialog] = useState(false);

  // Sync selectedIds whenever items change (clean up IDs of deleted items)
  useEffect(() => {
    setSelectedIds((prev) => prev.filter((id) => items.some((item) => item.id === id)));
  }, [items]);

  // Filter items
  const filteredItems = items.filter((item) => {
    const q = searchTerm.toLowerCase();
    return (
      item.name.toLowerCase().includes(q) ||
      item.cccd.includes(q) ||
      item.address.toLowerCase().includes(q) ||
      item.contractTypeDesc.toLowerCase().includes(q) ||
      (item.date && item.date.toLowerCase().includes(q)) ||
      (item.companyName && item.companyName.toLowerCase().includes(q)) ||
      (item.companyTaxCode && item.companyTaxCode.includes(q))
    );
  });

  const filteredItemIds = filteredItems.map((item) => item.id);
  const isAllSelected = filteredItemIds.length > 0 && filteredItemIds.every((id) => selectedIds.includes(id));
  const isSomeSelected = filteredItemIds.some((id) => selectedIds.includes(id)) && !isAllSelected;

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...filteredItemIds])));
    } else {
      setSelectedIds((prev) => prev.filter((id) => !filteredItemIds.includes(id)));
    }
  };

  const handleToggleItem = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleClearSelection = () => {
    setSelectedIds([]);
  };

  const selectedItems = items.filter((item) => selectedIds.includes(item.id));
  const selectedCount = selectedItems.length;

  return (
    <Card
      variant="outlined"
      sx={{
        borderRadius: 2,
        bgcolor: '#FFFFFF',
        borderColor: '#E2E8F0',
        boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
      }}
    >
      {/* Top Header & Toolbar */}
      <CardContent sx={{ pb: 1.5, borderBottom: '1px solid #F1F5F9' }}>
        <Box
          sx={{
            display: 'flex',
            flexDirection: { xs: 'column', lg: 'row' },
            justifyContent: 'space-between',
            alignItems: { xs: 'flex-start', lg: 'center' },
            gap: 2,
            mb: 2,
          }}
        >
          <Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
              <Typography variant="h6" sx={{ fontWeight: 700, color: '#0F172A', fontSize: '1.05rem' }}>
                Hàng đợi Hóa đơn ({items.length} hồ sơ)
              </Typography>
              <Chip
                size="small"
                label={`${items.length * 2} dòng Excel`}
                sx={{ bgcolor: '#F0F9FF', color: '#0369A1', fontWeight: 600, fontSize: '0.7rem', height: 22 }}
              />
              {selectedCount > 0 && (
                <Chip
                  size="small"
                  icon={<CheckCircleIcon sx={{ fontSize: '14px !important', color: '#0288D1 !important' }} />}
                  label={`Đã chọn ${selectedCount}/${items.length} hồ sơ`}
                  sx={{
                    bgcolor: '#EFF6FF',
                    color: '#1E40AF',
                    fontWeight: 700,
                    fontSize: '0.72rem',
                    height: 22,
                    border: '1px solid #BFDBFE',
                  }}
                />
              )}
            </Box>
            <Typography variant="body2" sx={{ color: '#64748B', fontSize: '0.8rem', mt: 0.25 }}>
              Tích chọn từng mục để xuất Excel theo yêu cầu hoặc xuất toàn bộ danh sách
            </Typography>
          </Box>

          {/* Action buttons (Unified, no duplicates) */}
          <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
            <Button
              variant="outlined"
              size="small"
              onClick={() => setShowTwoLineMode(!showTwoLineMode)}
              startIcon={<LayersIcon sx={{ fontSize: '15px !important' }} />}
              sx={{
                textTransform: 'none',
                fontWeight: 600,
                fontSize: '0.8rem',
                borderColor: showTwoLineMode ? '#0288D1' : '#CBD5E1',
                bgcolor: showTwoLineMode ? '#F0F9FF' : 'transparent',
                color: showTwoLineMode ? '#0288D1' : '#475569',
                borderRadius: 1.5,
              }}
            >
              {showTwoLineMode ? 'Chế độ gộp' : 'Xem chi tiết 2 dòng'}
            </Button>

            {selectedCount > 0 ? (
              <>
                <Button
                  variant="outlined"
                  size="small"
                  onClick={() => onOpenPreview(selectedItems)}
                  startIcon={<TableViewIcon sx={{ fontSize: '15px !important' }} />}
                  sx={{
                    textTransform: 'none',
                    fontWeight: 600,
                    fontSize: '0.8rem',
                    borderColor: '#93C5FD',
                    color: '#0288D1',
                    bgcolor: '#F0F9FF',
                    borderRadius: 1.5,
                  }}
                >
                  Xem trước ({selectedCount})
                </Button>

                {onDeleteMultiple && (
                  <Button
                    variant="outlined"
                    color="error"
                    size="small"
                    onClick={() => setOpenDeleteMultipleDialog(true)}
                    startIcon={<DeleteIcon sx={{ fontSize: '15px !important' }} />}
                    sx={{ textTransform: 'none', fontWeight: 600, fontSize: '0.8rem', borderRadius: 1.5 }}
                  >
                    Xóa ({selectedCount})
                  </Button>
                )}

                <Button
                  variant="contained"
                  size="small"
                  onClick={() => onExportExcel(selectedItems)}
                  startIcon={<FileDownloadIcon sx={{ fontSize: '16px !important' }} />}
                  sx={{
                    textTransform: 'none',
                    fontWeight: 700,
                    fontSize: '0.8rem',
                    bgcolor: '#16A34A',
                    borderRadius: 1.5,
                    boxShadow: 'none',
                    '&:hover': { bgcolor: '#15803D' },
                  }}
                >
                  Xuất Excel ({selectedCount} hồ sơ)
                </Button>

                <Button
                  variant="text"
                  size="small"
                  onClick={handleClearSelection}
                  sx={{ textTransform: 'none', fontWeight: 600, fontSize: '0.78rem', color: '#64748B' }}
                >
                  Bỏ chọn
                </Button>
              </>
            ) : (
              <>
                {onOpenUserGuide && (
                  <Button
                    variant="text"
                    size="small"
                    onClick={onOpenUserGuide}
                    startIcon={<MenuBookIcon sx={{ fontSize: '15px !important', color: '#0288D1' }} />}
                    sx={{
                      textTransform: 'none',
                      fontWeight: 600,
                      fontSize: '0.8rem',
                      color: '#0288D1',
                      borderRadius: 1.5,
                      '&:hover': { bgcolor: '#F0F9FF' },
                    }}
                  >
                    Hướng dẫn nhập MISA
                  </Button>
                )}

                <Button
                  variant="outlined"
                  size="small"
                  onClick={() => onOpenPreview(items)}
                  disabled={items.length === 0}
                  startIcon={<TableViewIcon sx={{ fontSize: '15px !important' }} />}
                  sx={{
                    textTransform: 'none',
                    fontWeight: 600,
                    fontSize: '0.8rem',
                    borderColor: '#CBD5E1',
                    color: '#334155',
                    borderRadius: 1.5,
                  }}
                >
                  Xem trước mẫu
                </Button>

                {items.length > 0 && (
                  <Button
                    variant="outlined"
                    color="error"
                    size="small"
                    onClick={onClearAll}
                    startIcon={<DeleteIcon sx={{ fontSize: '15px !important' }} />}
                    sx={{ textTransform: 'none', fontWeight: 600, fontSize: '0.8rem', borderRadius: 1.5 }}
                  >
                    Xóa tất cả
                  </Button>
                )}

                <Button
                  variant="contained"
                  size="small"
                  onClick={() => onExportExcel(items)}
                  disabled={items.length === 0}
                  startIcon={<FileDownloadIcon sx={{ fontSize: '16px !important' }} />}
                  sx={{
                    textTransform: 'none',
                    fontWeight: 600,
                    fontSize: '0.8rem',
                    bgcolor: '#16A34A',
                    borderRadius: 1.5,
                    boxShadow: 'none',
                    '&:hover': { bgcolor: '#15803D' },
                  }}
                >
                  Xuất File Excel (.xlsx)
                </Button>
              </>
            )}
          </Stack>
        </Box>

        {/* Search bar */}
        <TextField
          size="small"
          placeholder="Tìm kiếm theo tên khách hàng, CCCD, MST, nội dung hợp đồng, ngày lập..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          fullWidth
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon sx={{ color: '#64748B', fontSize: 18 }} />
                </InputAdornment>
              ),
            },
          }}
          sx={{
            '& .MuiOutlinedInput-root': { fontSize: '0.85rem', bgcolor: '#F8FAFC' },
          }}
        />

        {/* Informational Selection Indicator Banner without redundant buttons */}
        {selectedCount > 0 && (
          <Box
            sx={{
              mt: 1.5,
              py: 0.75,
              px: 1.5,
              bgcolor: '#F0F9FF',
              borderRadius: 1.5,
              border: '1px solid #BAE6FD',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1.5,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <CheckCircleIcon sx={{ color: '#0288D1', fontSize: 18 }} />
              <Typography variant="body2" sx={{ fontWeight: 600, color: '#0369A1', fontSize: '0.82rem' }}>
                Đang tích chọn {selectedCount} / {items.length} hồ sơ ({selectedCount * 2} dòng Excel).
                Bấm nút "Xuất Excel" màu xanh ở thanh công cụ phía trên để tải file các mục này.
              </Typography>
            </Box>

            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              {onDeleteMultiple && (
                <Button
                  variant="outlined"
                  color="error"
                  size="small"
                  onClick={() => setOpenDeleteMultipleDialog(true)}
                  startIcon={<DeleteIcon sx={{ fontSize: 14 }} />}
                  sx={{ textTransform: 'none', fontWeight: 600, fontSize: '0.78rem', borderRadius: 1.5, bgcolor: '#FFFFFF' }}
                >
                  Xóa ({selectedCount})
                </Button>
              )}
              <Button
                variant="text"
                size="small"
                onClick={handleClearSelection}
                sx={{ textTransform: 'none', fontWeight: 600, fontSize: '0.78rem', color: '#0288D1', p: 0.5 }}
              >
                Bỏ chọn tất cả
              </Button>
            </Stack>
          </Box>
        )}
      </CardContent>

      {/* Table Area */}
      <TableContainer component={Paper} elevation={0} sx={{ maxHeight: 540, bgcolor: '#FFFFFF' }}>
        <Table stickyHeader size="small">
          <TableHead>
            <TableRow>
              <TableCell padding="checkbox" sx={{ bgcolor: '#F8FAFC', width: 44, pl: 1.5 }}>
                <Tooltip title={isAllSelected ? 'Bỏ chọn tất cả' : 'Chọn tất cả hồ sơ'}>
                  <Checkbox
                    size="small"
                    color="primary"
                    checked={isAllSelected}
                    indeterminate={isSomeSelected}
                    onChange={(e) => handleSelectAll(e.target.checked)}
                    disabled={filteredItems.length === 0}
                    aria-label="Chọn tất cả hồ sơ"
                  />
                </Tooltip>
              </TableCell>
              <TableCell sx={{ fontWeight: 700, bgcolor: '#F8FAFC', color: '#334155', fontSize: '0.78rem', width: 45 }}>STT</TableCell>
              <TableCell sx={{ fontWeight: 700, bgcolor: '#F8FAFC', color: '#334155', fontSize: '0.78rem', width: 95 }}>Ngày lập</TableCell>
              <TableCell sx={{ fontWeight: 700, bgcolor: '#F8FAFC', color: '#334155', fontSize: '0.78rem' }}>Khách hàng & CCCD/MST</TableCell>
              <TableCell sx={{ fontWeight: 700, bgcolor: '#F8FAFC', color: '#334155', fontSize: '0.78rem' }}>Địa chỉ</TableCell>
              <TableCell sx={{ fontWeight: 700, bgcolor: '#F8FAFC', color: '#334155', fontSize: '0.78rem' }}>Nội dung hàng hóa / dịch vụ</TableCell>
              <TableCell align="right" sx={{ fontWeight: 700, bgcolor: '#F8FAFC', color: '#334155', fontSize: '0.78rem' }}>Phí CC</TableCell>
              <TableCell align="right" sx={{ fontWeight: 700, bgcolor: '#F8FAFC', color: '#334155', fontSize: '0.78rem' }}>Thù lao</TableCell>
              <TableCell align="right" sx={{ fontWeight: 700, bgcolor: '#F8FAFC', color: '#334155', fontSize: '0.78rem' }}>Thuế (%)</TableCell>
              <TableCell align="right" sx={{ fontWeight: 700, bgcolor: '#F8FAFC', color: '#334155', fontSize: '0.78rem' }}>Tổng cộng</TableCell>
              <TableCell align="center" sx={{ fontWeight: 700, bgcolor: '#F8FAFC', color: '#334155', fontSize: '0.78rem', width: 110 }}>Thao tác</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filteredItems.length === 0 ? (
              <TableRow>
                <TableCell colSpan={11} align="center" sx={{ py: 6 }}>
                  <Typography variant="body2" sx={{ color: '#64748B', fontWeight: 500 }}>
                    {items.length === 0
                      ? 'Chưa có hồ sơ nào trong hàng đợi. Hãy dán ảnh (Ctrl + V) hoặc tải ảnh hồ sơ công chứng lên ở phía trên.'
                      : 'Không tìm thấy hồ sơ phù hợp với từ khóa tìm kiếm.'}
                  </Typography>
                </TableCell>
              </TableRow>
            ) : showTwoLineMode ? (
              // 2-Line MISA Batch Preview Mode
              filteredItems.flatMap((item, index) => {
                const itemIndex = item.stt || index + 1;
                const vatRate = item.vatRate ?? 8;
                const totalVat = calculateVAT(item.notaryFee, vatRate) + calculateVAT(item.serviceFee, vatRate);
                const isSelected = selectedIds.includes(item.id);
                const itemDate = item.date || getTodayFormatted();

                return [
                  // Row 1: Phí công chứng
                  <TableRow
                    key={`${item.id}-row1`}
                    sx={{
                      bgcolor: isSelected ? '#F0F9FF' : undefined,
                      borderLeft: isSelected ? '3px solid #0288D1' : '3px solid transparent',
                      '&:hover': { bgcolor: isSelected ? '#E0F2FE' : '#F8FAFC' },
                    }}
                  >
                    <TableCell
                      rowSpan={2}
                      padding="checkbox"
                      sx={{
                        verticalAlign: 'top',
                        pl: 1.5,
                        bgcolor: isSelected ? '#F0F9FF' : undefined,
                      }}
                    >
                      <Checkbox
                        size="small"
                        color="primary"
                        checked={isSelected}
                        onChange={() => handleToggleItem(item.id)}
                      />
                    </TableCell>
                    <TableCell
                      rowSpan={2}
                      sx={{
                        verticalAlign: 'top',
                        fontWeight: 700,
                        color: '#0F172A',
                        fontSize: '0.82rem',
                        bgcolor: isSelected ? '#F0F9FF' : undefined,
                      }}
                    >
                      {itemIndex}
                    </TableCell>
                    <TableCell
                      rowSpan={2}
                      sx={{
                        verticalAlign: 'top',
                        color: '#334155',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        bgcolor: isSelected ? '#F0F9FF' : undefined,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {itemDate}
                    </TableCell>
                    <TableCell sx={{ verticalAlign: 'top' }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 700, color: item.isCompany ? '#0369A1' : '#0F172A', fontSize: '0.85rem' }}>
                          {item.companyName || item.name}
                        </Typography>
                        {item.isCompany ? (
                          <Chip size="small" label="Doanh nghiệp" sx={{ height: 18, fontSize: '0.62rem', fontWeight: 700, bgcolor: '#DBEAFE', color: '#1E40AF' }} />
                        ) : (
                          <Chip size="small" label="Cá nhân" sx={{ height: 18, fontSize: '0.62rem', fontWeight: 600, bgcolor: '#F1F5F9', color: '#475569' }} />
                        )}
                      </Box>
                      <Typography variant="caption" sx={{ color: '#64748B', fontSize: '0.75rem', display: 'block' }}>
                        {item.isCompany ? 'MST: ' : 'CCCD: '}{item.companyTaxCode || item.cccd}
                      </Typography>
                      {item.isCompany && item.buyerPersonName && (
                        <Typography variant="caption" sx={{ color: '#475569', fontSize: '0.72rem', display: 'block' }}>
                          Người mua/Đại diện: {item.buyerPersonName}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell rowSpan={2} sx={{ verticalAlign: 'top', color: '#334155', fontSize: '0.8rem', maxWidth: 220, bgcolor: isSelected ? '#F0F9FF' : undefined }}>
                      {item.companyAddress || item.address}
                    </TableCell>
                    <TableCell sx={{ verticalAlign: 'top' }}>
                      <Typography variant="body2" sx={{ color: '#0F172A', fontSize: '0.82rem', fontWeight: 500 }}>
                        {item.contractTypeDesc}
                      </Typography>
                      <Chip size="small" label="Dòng 1: Phí công chứng" sx={{ height: 18, fontSize: '0.65rem', mt: 0.5, bgcolor: '#F0F9FF', color: '#0369A1' }} />
                    </TableCell>
                    <TableCell align="right" sx={{ verticalAlign: 'top', fontWeight: 600, color: '#0F172A', fontSize: '0.82rem' }}>
                      {formatVND(item.notaryFee)}
                    </TableCell>
                    <TableCell align="right" sx={{ verticalAlign: 'top', color: '#64748B', fontSize: '0.82rem' }}>
                      -
                    </TableCell>
                    <TableCell align="right" rowSpan={2} sx={{ verticalAlign: 'middle', fontWeight: 600, fontSize: '0.82rem', bgcolor: isSelected ? '#F0F9FF' : undefined }}>
                      {vatRate}% <br />
                      <Typography variant="caption" sx={{ color: '#64748B', fontSize: '0.7rem' }}>
                        Thuế: {formatVND(totalVat)}
                      </Typography>
                    </TableCell>
                    <TableCell align="right" rowSpan={2} sx={{ verticalAlign: 'middle', fontWeight: 700, color: '#0F172A', fontSize: '0.85rem', bgcolor: isSelected ? '#F0F9FF' : undefined }}>
                      {formatVND(item.notaryFee + item.serviceFee + totalVat)}
                    </TableCell>
                    <TableCell align="center" rowSpan={2} sx={{ verticalAlign: 'middle', bgcolor: isSelected ? '#F0F9FF' : undefined }}>
                      <Stack direction="row" spacing={0.5} sx={{ justifyContent: 'center' }}>
                        <Tooltip title="Sửa hồ sơ">
                          <IconButton size="small" onClick={() => onEdit(item)} sx={{ color: '#0288D1' }}>
                            <EditIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Xóa">
                          <IconButton size="small" onClick={() => onDelete(item.id)} sx={{ color: '#DC2626' }}>
                            <DeleteIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        </Tooltip>
                      </Stack>
                    </TableCell>
                  </TableRow>,
                  // Row 2: Thù lao
                  <TableRow
                    key={`${item.id}-row2`}
                    sx={{
                      bgcolor: isSelected ? '#F0F9FF' : '#FDFEFE',
                      borderLeft: isSelected ? '3px solid #0288D1' : '3px solid transparent',
                      '&:hover': { bgcolor: isSelected ? '#E0F2FE' : '#F8FAFC' },
                    }}
                  >
                    <TableCell sx={{ color: '#64748B', fontSize: '0.78rem' }}>
                      (Thông tin chung bỏ trống dòng 2 theo chuẩn MISA)
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" sx={{ color: '#334155', fontSize: '0.82rem', fontWeight: 600 }}>
                        Thù lao
                      </Typography>
                      <Chip size="small" label="Dòng 2: Thù lao soạn thảo" sx={{ height: 18, fontSize: '0.65rem', mt: 0.5, bgcolor: '#F1F5F9', color: '#475569' }} />
                    </TableCell>
                    <TableCell align="right" sx={{ color: '#64748B', fontSize: '0.82rem' }}>
                      -
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 600, color: '#0F172A', fontSize: '0.82rem' }}>
                      {formatVND(item.serviceFee)}
                    </TableCell>
                  </TableRow>,
                ];
              })
            ) : (
              // Normal Summary Row Mode
              filteredItems.map((item, index) => {
                const itemIndex = item.stt || index + 1;
                const vatRate = item.vatRate ?? 8;
                const subTotal = item.notaryFee + item.serviceFee;
                const totalVat = calculateVAT(item.notaryFee, vatRate) + calculateVAT(item.serviceFee, vatRate);
                const grandTotal = subTotal + totalVat;
                const isSelected = selectedIds.includes(item.id);
                const itemDate = item.date || getTodayFormatted();

                return (
                  <TableRow
                    key={item.id}
                    sx={{
                      bgcolor: isSelected ? '#F0F9FF' : undefined,
                      borderLeft: isSelected ? '3px solid #0288D1' : '3px solid transparent',
                      '&:hover': { bgcolor: isSelected ? '#E0F2FE' : '#F8FAFC' },
                    }}
                  >
                    <TableCell padding="checkbox" sx={{ pl: 1.5 }}>
                      <Checkbox
                        size="small"
                        color="primary"
                        checked={isSelected}
                        onChange={() => handleToggleItem(item.id)}
                      />
                    </TableCell>
                    <TableCell sx={{ fontWeight: 700, color: '#0F172A', fontSize: '0.82rem' }}>
                      {itemIndex}
                    </TableCell>
                    <TableCell sx={{ color: '#334155', fontSize: '0.8rem', fontWeight: 600, whiteSpace: 'nowrap' }}>
                      {itemDate}
                    </TableCell>
                    <TableCell>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap', mb: 0.25 }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 700, color: item.isCompany ? '#0369A1' : '#0F172A', fontSize: '0.85rem' }}>
                          {item.companyName || item.name}
                        </Typography>
                        {item.isCompany ? (
                          <Chip size="small" label="Doanh nghiệp" sx={{ height: 18, fontSize: '0.62rem', fontWeight: 700, bgcolor: '#DBEAFE', color: '#1E40AF' }} />
                        ) : (
                          <Chip size="small" label="Cá nhân" sx={{ height: 18, fontSize: '0.62rem', fontWeight: 600, bgcolor: '#F1F5F9', color: '#475569' }} />
                        )}
                      </Box>
                      <Typography variant="caption" sx={{ color: '#64748B', fontSize: '0.75rem', display: 'block' }}>
                        {item.isCompany ? 'MST: ' : 'CCCD: '}{item.companyTaxCode || item.cccd}
                      </Typography>
                      {item.isCompany && item.buyerPersonName && (
                        <Typography variant="caption" sx={{ color: '#475569', fontSize: '0.72rem', display: 'block' }}>
                          Người mua/Đại diện: {item.buyerPersonName}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell sx={{ color: '#334155', fontSize: '0.8rem', maxWidth: 200 }}>
                      {item.companyAddress || item.address}
                    </TableCell>
                    <TableCell sx={{ color: '#0F172A', fontSize: '0.82rem', maxWidth: 260 }}>
                      {item.contractTypeDesc}
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 600, color: '#0F172A', fontSize: '0.82rem' }}>
                      {formatVND(item.notaryFee)}
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 600, color: '#334155', fontSize: '0.82rem' }}>
                      {formatVND(item.serviceFee)}
                    </TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem', color: '#475569' }}>
                      {vatRate}%
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700, color: '#0F172A', fontSize: '0.85rem' }}>
                      {formatVND(grandTotal)}
                    </TableCell>
                    <TableCell align="center">
                      <Stack direction="row" spacing={0.5} sx={{ justifyContent: 'center' }}>
                        <Tooltip title="Nhân bản">
                          <IconButton size="small" onClick={() => onDuplicate(item)} sx={{ color: '#475569' }}>
                            <ContentCopyIcon sx={{ fontSize: 15 }} />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Sửa">
                          <IconButton size="small" onClick={() => onEdit(item)} sx={{ color: '#0288D1' }}>
                            <EditIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Xóa">
                          <IconButton size="small" onClick={() => onDelete(item.id)} sx={{ color: '#DC2626' }}>
                            <DeleteIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        </Tooltip>
                      </Stack>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </TableContainer>

      {/* Delete Multiple Confirmation Dialog */}
      <Dialog
        open={openDeleteMultipleDialog}
        onClose={() => setOpenDeleteMultipleDialog(false)}
        maxWidth="xs"
        fullWidth
        slotProps={{ paper: { sx: { borderRadius: 2.5, p: 1 } } }}
      >
        <DialogTitle sx={{ fontWeight: 700, fontSize: '1.05rem', color: '#DC2626', pb: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
          <DeleteIcon color="error" />
          Xác nhận xóa {selectedCount} hồ sơ
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ color: '#334155', lineHeight: 1.6 }}>
            Bạn có chắc chắn muốn xóa <strong>{selectedCount}</strong> hồ sơ đã chọn (tương ứng với <strong>{selectedCount * 2}</strong> dòng hóa đơn Excel) khỏi hàng đợi không? Thao tác này không thể hoàn tác.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 2, pb: 1.5, gap: 1 }}>
          <Button
            onClick={() => setOpenDeleteMultipleDialog(false)}
            variant="outlined"
            size="small"
            sx={{ textTransform: 'none', fontWeight: 600, borderRadius: 1.5, borderColor: '#CBD5E1', color: '#475569' }}
          >
            Hủy
          </Button>
          <Button
            onClick={() => {
              if (onDeleteMultiple && selectedIds.length > 0) {
                onDeleteMultiple(selectedIds);
              }
              setSelectedIds([]);
              setOpenDeleteMultipleDialog(false);
            }}
            variant="contained"
            color="error"
            size="small"
            startIcon={<DeleteIcon sx={{ fontSize: 16 }} />}
            sx={{ textTransform: 'none', fontWeight: 600, borderRadius: 1.5, boxShadow: 'none' }}
          >
            Xác nhận xóa ({selectedCount})
          </Button>
        </DialogActions>
      </Dialog>
    </Card>
  );
};

