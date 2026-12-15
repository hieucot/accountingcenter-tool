import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  TextField,
  Typography,
  Box,
  Grid,
  Chip,
  InputAdornment,
  Alert,
  Table,
  TableHead,
  TableRow,
  TableCell,
  TableBody,
  IconButton,
  Paper,
  Stack,
} from '@mui/material';
import EditIcon from '@mui/icons-material/Edit';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import TableRowsIcon from '@mui/icons-material/TableRows';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import Tooltip from '@mui/material/Tooltip';
import { InvoiceItem, InvoiceLineItem } from '../types';
import { formatNumber, formatVND, standardizeContractDesc } from '../utils/formatters';

interface EditDossierDialogProps {
  open: boolean;
  item: InvoiceItem | null;
  onClose: () => void;
  onSave: (updatedItem: InvoiceItem) => void;
}

export const EditDossierDialog: React.FC<EditDossierDialogProps> = ({
  open,
  item,
  onClose,
  onSave,
}) => {
  const [formData, setFormData] = useState<InvoiceItem | null>(item);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    setFormData(item ? JSON.parse(JSON.stringify(item)) : null);
    setValidationError(null);
  }, [item]);

  if (!formData) return null;

  const handleSave = () => {
    const finalDesc = standardizeContractDesc(formData.contractTypeDesc || '');

    if (formData.isCompany) {
      const cName = (formData.companyName || formData.name || '').trim().toUpperCase();
      if (!cName) {
        setValidationError('Vui lòng nhập Tên Công ty / Tổ chức.');
        return;
      }
      onSave({
        ...formData,
        name: cName,
        companyName: cName,
        contractTypeDesc: finalDesc,
        companyTaxCode: formData.companyTaxCode || formData.cccd,
        companyAddress: formData.companyAddress || formData.address,
      });
    } else {
      if (!formData.name.trim()) {
        setValidationError('Vui lòng nhập họ tên người mua hàng.');
        return;
      }
      onSave({
        ...formData,
        contractTypeDesc: finalDesc,
      });
    }
    setValidationError(null);
    onClose();
  };

  const lineItems = formData.lineItems || [];
  const hasMultiLines = lineItems.length > 0;

  const handleAddLineItem = () => {
    const newItem: InvoiceLineItem = {
      id: `line-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      description: formData.contractTypeDesc || 'Phí công chứng dịch vụ',
      unit: 'Bộ',
      quantity: 1,
      unitPrice: 50000,
      amount: 50000,
    };
    setFormData({ ...formData, lineItems: [...lineItems, newItem] });
  };

  const handleUpdateLineItem = (index: number, field: keyof InvoiceLineItem, value: any) => {
    const updated = [...lineItems];
    const line = { ...updated[index], [field]: value };
    
    if (field === 'quantity' || field === 'unitPrice') {
      const q = Number(field === 'quantity' ? value : line.quantity) || 0;
      const p = Number(field === 'unitPrice' ? value : line.unitPrice) || 0;
      line.amount = q * p;
    }
    
    updated[index] = line;
    setFormData({ ...formData, lineItems: updated });
  };

  const handleDeleteLineItem = (index: number) => {
    const updated = lineItems.filter((_, i) => i !== index);
    setFormData({ ...formData, lineItems: updated });
  };

  const handleDuplicateLineItem = (index: number) => {
    const itemToClone = lineItems[index];
    const cloned: InvoiceLineItem = {
      ...itemToClone,
      id: `line-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    };
    const updated = [...lineItems];
    updated.splice(index + 1, 0, cloned);
    setFormData({ ...formData, lineItems: updated });
  };

  const handleAddServiceFeeLine = () => {
    const newItem: InvoiceLineItem = {
      id: `line-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      description: 'Thù lao',
      unit: 'Bộ',
      quantity: 1,
      unitPrice: formData?.serviceFee || 200000,
      amount: formData?.serviceFee || 200000,
      isServiceFee: true,
    };
    setFormData({ ...formData, lineItems: [...lineItems, newItem] });
  };

  const handleConvertToMultiLines = () => {
    const initialLines: InvoiceLineItem[] = [
      {
        id: `line-1`,
        description: formData.contractTypeDesc || 'Phí công chứng Hợp đồng',
        unit: 'Bộ',
        quantity: 1,
        unitPrice: formData.notaryFee || 50000,
        amount: formData.notaryFee || 50000,
      },
      {
        id: `line-2`,
        description: 'Thù lao',
        unit: 'Bộ',
        quantity: formData.serviceFeeQty || 1,
        unitPrice: formData.serviceFee || 200000,
        amount: (formData.serviceFeeQty || 1) * (formData.serviceFee || 200000),
        isServiceFee: true,
      },
    ];
    setFormData({ ...formData, lineItems: initialLines });
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth slotProps={{ paper: { sx: { borderRadius: 2.5 } } }}>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5, pb: 1 }}>
        <Box
          sx={{
            width: 38,
            height: 38,
            borderRadius: 2,
            bgcolor: '#F0F9FF',
            color: '#0288D1',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <EditIcon />
        </Box>
        <Box>
          <Typography variant="h6" sx={{ fontWeight: 800, fontSize: '1.1rem', color: '#0F172A' }}>
            Chỉnh sửa thông tin Hồ sơ #{formData.stt}
          </Typography>
          <Typography variant="caption" sx={{ color: '#64748B' }}>
            Cập nhật thông tin khách hàng và các dòng phí dịch vụ công chứng
          </Typography>
        </Box>
      </DialogTitle>

      <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {validationError && (
          <Alert severity="warning" onClose={() => setValidationError(null)} sx={{ borderRadius: 1.5 }}>
            {validationError}
          </Alert>
        )}
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 4 }}>
            <TextField
              label="Số thứ tự (STT)"
              type="number"
              size="small"
              fullWidth
              value={formData.stt}
              onChange={(e) => setFormData({ ...formData, stt: Number(e.target.value) || 1 })}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <TextField
              label="Ngày lập hóa đơn"
              size="small"
              fullWidth
              value={formData.date}
              onChange={(e) => setFormData({ ...formData, date: e.target.value })}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <TextField
              label="Thuế suất GTGT (%)"
              type="number"
              size="small"
              fullWidth
              value={formData.vatRate}
              onChange={(e) => setFormData({ ...formData, vatRate: Number(e.target.value) || 8 })}
            />
            <Box sx={{ display: 'flex', gap: 0.5, mt: 0.5 }}>
              {[8, 10, 0].map((rate) => (
                <Chip
                  key={rate}
                  size="small"
                  label={`${rate}%`}
                  onClick={() => setFormData({ ...formData, vatRate: rate })}
                  color={formData.vatRate === rate ? 'primary' : 'default'}
                  variant={formData.vatRate === rate ? 'filled' : 'outlined'}
                  sx={{ cursor: 'pointer', height: 20, fontSize: '0.68rem', fontWeight: 600 }}
                />
              ))}
            </Box>
          </Grid>

          <Grid size={{ xs: 12 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', bgcolor: formData.isCompany ? '#EFF6FF' : '#F8FAFC', p: 1, px: 1.5, borderRadius: 1.5, border: '1px solid', borderColor: formData.isCompany ? '#93C5FD' : '#E2E8F0' }}>
              <Button
                size="small"
                variant={formData.isCompany ? 'contained' : 'outlined'}
                onClick={() => setFormData({ ...formData, isCompany: !formData.isCompany })}
                sx={{
                  textTransform: 'none',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  bgcolor: formData.isCompany ? '#0288D1' : 'transparent',
                }}
              >
                {formData.isCompany ? '✓ Đang là: Hóa đơn Doanh nghiệp / Tổ chức' : 'Chuyển sang Hóa đơn Công ty'}
              </Button>
            </Box>
          </Grid>

          {formData.isCompany ? (
            <>
              <Grid size={{ xs: 12, sm: 8 }}>
                <TextField
                  label="Tên Công ty / Tổ chức (*)"
                  size="small"
                  fullWidth
                  required
                  value={formData.companyName || formData.name}
                  onChange={(e) => setFormData({
                    ...formData,
                    companyName: e.target.value.toUpperCase(),
                    name: e.target.value.toUpperCase(),
                  })}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#F0F9FF' } }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  label="Mã số thuế Công ty (*)"
                  size="small"
                  fullWidth
                  required
                  value={formData.companyTaxCode || formData.cccd}
                  onChange={(e) => setFormData({
                    ...formData,
                    companyTaxCode: e.target.value.trim(),
                    cccd: e.target.value.trim(),
                  })}
                />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <TextField
                  label="Địa chỉ trụ sở Công ty (*)"
                  size="small"
                  fullWidth
                  required
                  value={formData.companyAddress || formData.address}
                  onChange={(e) => setFormData({
                    ...formData,
                    companyAddress: e.target.value,
                    address: e.target.value,
                  })}
                />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <TextField
                  label="Người mua hàng / Đại diện liên hệ (Tùy chọn)"
                  size="small"
                  fullWidth
                  value={formData.buyerPersonName || ''}
                  onChange={(e) => setFormData({ ...formData, buyerPersonName: e.target.value.toUpperCase() })}
                />
              </Grid>
            </>
          ) : (
            <>
              <Grid size={{ xs: 12, sm: 7.5 }}>
                <TextField
                  label="Người mua hàng (Họ tên IN HOA) (*)"
                  size="small"
                  fullWidth
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value.toUpperCase() })}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4.5 }}>
                <TextField
                  label="Số CCCD (12 số) (*)"
                  size="small"
                  fullWidth
                  required
                  value={formData.cccd}
                  onChange={(e) => setFormData({ ...formData, cccd: e.target.value.trim() })}
                />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <TextField
                  label="Địa chỉ xuất hóa đơn (Cột D Excel) (*)"
                  size="small"
                  fullWidth
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                />
              </Grid>
            </>
          )}

          {/* Biểu phí & Chi tiết các dòng - HÀNG NGANG */}
          <Grid size={{ xs: 12 }}>
            <Box sx={{ borderTop: '1px solid #E2E8F0', pt: 2, mt: 1 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5, flexWrap: 'wrap', gap: 1 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#0F172A' }}>
                  Chi tiết dòng hóa đơn:
                </Typography>
                {hasMultiLines ? (
                  <Button
                    size="small"
                    color="error"
                    onClick={() => setFormData({ ...formData, lineItems: undefined })}
                    sx={{ textTransform: 'none', fontWeight: 600, fontSize: '0.78rem' }}
                  >
                    Chuyển về dạng 2 dòng đơn giản
                  </Button>
                ) : (
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={handleConvertToMultiLines}
                    startIcon={<TableRowsIcon sx={{ fontSize: 16 }} />}
                    sx={{ textTransform: 'none', fontWeight: 600, fontSize: '0.78rem', color: '#0288D1', borderColor: '#BAE6FD' }}
                  >
                    + Nhập nhiều dòng dịch vụ (Nhiều thửa / Nhiều hợp đồng)
                  </Button>
                )}
              </Box>

              {hasMultiLines ? (
                /* Multi-line card items inside Edit Dialog - TO RÕ RÀNG */
                <Stack spacing={2}>
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, maxHeight: '55vh', overflowY: 'auto', pr: 0.5 }}>
                    {lineItems.map((lItem, idx) => (
                      <Box
                        key={lItem.id || idx}
                        sx={{
                          p: 2,
                          borderRadius: 2,
                          bgcolor: lItem.isServiceFee ? '#FFFDF5' : '#F8FAFC',
                          border: '1.5px solid',
                          borderColor: lItem.isServiceFee ? '#FDE68A' : '#E2E8F0',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 1.5,
                        }}
                      >
                        {/* Header của dòng */}
                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
                          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                            <Box
                              sx={{
                                bgcolor: lItem.isServiceFee ? '#D97706' : '#0F172A',
                                color: '#FFFFFF',
                                px: 1.2,
                                py: 0.3,
                                borderRadius: 1.5,
                                fontWeight: 800,
                                fontSize: '0.8rem',
                              }}
                            >
                              Dòng #{idx + 1}
                            </Box>
                            <Chip
                              size="small"
                              label={lItem.isServiceFee ? 'Thù lao dịch vụ' : 'Phí công chứng'}
                              sx={{
                                fontWeight: 700,
                                fontSize: '0.75rem',
                                bgcolor: lItem.isServiceFee ? '#FEF3C7' : '#E0F2FE',
                                color: lItem.isServiceFee ? '#92400E' : '#0288D1',
                              }}
                            />
                          </Stack>

                          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                            <Typography variant="body2" sx={{ fontWeight: 800, color: '#0F172A', fontSize: '0.92rem' }}>
                              Thành tiền: <span style={{ color: '#0288D1', fontWeight: 800 }}>{formatVND(lItem.amount || (lItem.quantity || 1) * (lItem.unitPrice || 0))}</span>
                            </Typography>

                            <Tooltip title="Nhân bản dòng này">
                              <IconButton
                                size="small"
                                onClick={() => handleDuplicateLineItem(idx)}
                                sx={{
                                  color: '#475569',
                                  bgcolor: '#FFFFFF',
                                  border: '1px solid #CBD5E1',
                                  borderRadius: 1.5,
                                  p: 0.5,
                                  '&:hover': { bgcolor: '#F1F5F9' },
                                }}
                              >
                                <ContentCopyIcon sx={{ fontSize: 16 }} />
                              </IconButton>
                            </Tooltip>

                            <Tooltip title="Xóa dòng này">
                              <IconButton
                                size="small"
                                color="error"
                                onClick={() => handleDeleteLineItem(idx)}
                                sx={{
                                  bgcolor: '#FFFFFF',
                                  border: '1px solid #FECACA',
                                  borderRadius: 1.5,
                                  p: 0.5,
                                  '&:hover': { bgcolor: '#FEF2F2' },
                                }}
                              >
                                <DeleteIcon sx={{ fontSize: 16 }} />
                              </IconButton>
                            </Tooltip>
                          </Stack>
                        </Box>

                        {/* Ô Tên hàng hóa dịch vụ: TO, RỘNG 100%, MULTILINE */}
                        <TextField
                          label={`Tên hàng hóa / dịch vụ (Dòng #${idx + 1}) (*)`}
                          size="small"
                          fullWidth
                          multiline
                          minRows={2}
                          maxRows={4}
                          value={lItem.description}
                          onChange={(e) => handleUpdateLineItem(idx, 'description', e.target.value)}
                          sx={{
                            bgcolor: '#FFFFFF',
                            '& .MuiInputLabel-root': { fontSize: '0.85rem', fontWeight: 600 },
                            '& .MuiOutlinedInput-input': { fontSize: '0.92rem', fontWeight: 600, color: '#0F172A', lineHeight: 1.5 },
                          }}
                        />

                        {/* 3 ô: ĐVT, Số lượng, Đơn giá */}
                        <Grid container spacing={1.5} sx={{ alignItems: 'center' }}>
                          <Grid size={{ xs: 4, sm: 3 }}>
                            <TextField
                              label="Đơn vị tính"
                              size="small"
                              fullWidth
                              value={lItem.unit || 'Bộ'}
                              onChange={(e) => handleUpdateLineItem(idx, 'unit', e.target.value)}
                              sx={{ bgcolor: '#FFFFFF', '& .MuiOutlinedInput-input': { fontSize: '0.9rem', textAlign: 'center', fontWeight: 600 } }}
                            />
                          </Grid>

                          <Grid size={{ xs: 4, sm: 3 }}>
                            <TextField
                              label="Số lượng"
                              type="number"
                              size="small"
                              fullWidth
                              value={lItem.quantity || 1}
                              onChange={(e) => handleUpdateLineItem(idx, 'quantity', Math.max(1, Number(e.target.value) || 1))}
                              sx={{ bgcolor: '#FFFFFF', '& .MuiOutlinedInput-input': { fontSize: '0.92rem', textAlign: 'center', fontWeight: 700 } }}
                            />
                          </Grid>

                          <Grid size={{ xs: 4, sm: 6 }}>
                            <TextField
                              label="Đơn giá (₫)"
                              size="small"
                              fullWidth
                              value={formatNumber(lItem.unitPrice)}
                              onChange={(e) => {
                                const val = Number(e.target.value.replace(/\D/g, '')) || 0;
                                handleUpdateLineItem(idx, 'unitPrice', val);
                              }}
                              slotProps={{
                                input: {
                                  endAdornment: <InputAdornment position="end"><Typography variant="caption" sx={{ fontWeight: 800 }}>₫</Typography></InputAdornment>,
                                },
                              }}
                              sx={{ bgcolor: '#FFFFFF', '& .MuiOutlinedInput-input': { fontSize: '0.95rem', fontWeight: 700, color: '#0F172A' } }}
                            />
                          </Grid>
                        </Grid>
                      </Box>
                    ))}
                  </Box>

                  <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={handleAddLineItem}
                      startIcon={<AddIcon />}
                      sx={{ textTransform: 'none', fontWeight: 700, fontSize: '0.8rem', borderRadius: 1.5, borderColor: '#0288D1', color: '#0288D1' }}
                    >
                      + Thêm dòng Phí công chứng
                    </Button>

                    <Button
                      size="small"
                      variant="outlined"
                      onClick={handleAddServiceFeeLine}
                      startIcon={<AddIcon />}
                      sx={{ textTransform: 'none', fontWeight: 700, fontSize: '0.8rem', borderRadius: 1.5, borderColor: '#F59E0B', color: '#D97706' }}
                    >
                      + Thêm dòng Thù lao
                    </Button>
                  </Stack>
                </Stack>
              ) : (
                /* Simple Fee Inputs - CLEAN HORIZONTAL ROW */
                <Grid container spacing={2}>
                  <Grid size={{ xs: 12, sm: 5 }}>
                    <TextField
                      label="Phí công chứng (VND)"
                      size="small"
                      fullWidth
                      value={formatNumber(formData.notaryFee)}
                      onChange={(e) => {
                        const numeric = Number(e.target.value.replace(/\D/g, ''));
                        setFormData({ ...formData, notaryFee: numeric || 0 });
                      }}
                      slotProps={{ input: { endAdornment: <InputAdornment position="end">₫</InputAdornment> } }}
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 5 }}>
                    <TextField
                      label="Thù lao (VND)"
                      size="small"
                      fullWidth
                      value={formatNumber(formData.serviceFee)}
                      onChange={(e) => {
                        const numeric = Number(e.target.value.replace(/\D/g, ''));
                        setFormData({ ...formData, serviceFee: numeric || 0 });
                      }}
                      slotProps={{ input: { endAdornment: <InputAdornment position="end">₫</InputAdornment> } }}
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 2 }}>
                    <TextField
                      label="SL Thù lao"
                      type="number"
                      size="small"
                      fullWidth
                      value={formData.serviceFeeQty || 1}
                      onChange={(e) => setFormData({ ...formData, serviceFeeQty: Math.max(1, Number(e.target.value) || 1) })}
                    />
                  </Grid>
                  <Grid size={{ xs: 12 }}>
                    <TextField
                      label="Tên hàng hóa dịch vụ (Dòng Phí công chứng)"
                      size="small"
                      fullWidth
                      multiline
                      rows={2}
                      value={formData.contractTypeDesc}
                      onChange={(e) => setFormData({ ...formData, contractTypeDesc: e.target.value })}
                      onBlur={() => setFormData({ ...formData, contractTypeDesc: standardizeContractDesc(formData.contractTypeDesc) })}
                    />
                  </Grid>
                </Grid>
              )}
            </Box>
          </Grid>
        </Grid>
      </DialogContent>

      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} sx={{ textTransform: 'none', color: '#64748B', fontWeight: 600 }}>
          Hủy bỏ
        </Button>
        <Button
          variant="contained"
          onClick={handleSave}
          sx={{
            bgcolor: '#0288D1',
            textTransform: 'none',
            fontWeight: 700,
            borderRadius: 1.5,
            px: 2.5,
            boxShadow: 'none',
            '&:hover': { bgcolor: '#0277BD' },
          }}
        >
          Lưu thay đổi
        </Button>
      </DialogActions>
    </Dialog>
  );
};
