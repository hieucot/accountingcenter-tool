import React from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Typography,
  Box,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Chip,
  IconButton,
  Alert,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import DownloadIcon from '@mui/icons-material/Download';
import TableViewIcon from '@mui/icons-material/TableView';
import { InvoiceItem } from '../types';
import { generateMisaTwoLineData, exportInvoicesToExcel } from '../utils/excelExport';
import { formatNumber } from '../utils/formatters';

interface ExcelPreviewModalProps {
  open: boolean;
  onClose: () => void;
  items: InvoiceItem[];
}

export const ExcelPreviewModal: React.FC<ExcelPreviewModalProps> = ({
  open,
  onClose,
  items,
}) => {
  const misaRows = generateMisaTwoLineData(items);

  const handleExport = () => {
    exportInvoicesToExcel(items);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="xl"
      fullWidth
      slotProps={{ paper: { sx: { borderRadius: 3 } } }}
    >
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pb: 1.5 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box
            sx={{
              width: 38,
              height: 38,
              borderRadius: 2,
              bgcolor: '#DCFCE7',
              color: '#15803D',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <TableViewIcon />
          </Box>
          <Box>
            <Typography variant="h6" sx={{ fontWeight: 800, fontSize: '1.15rem', color: '#0F172A' }}>
              Xem trước File mẫu danh sách hóa đơn MISA ({items.length} hồ sơ, {misaRows.length} dòng)
            </Typography>
            <Typography variant="caption" sx={{ color: '#64748B' }}>
              Chuẩn 100% mẫu nhập danh sách hóa đơn vào phần mềm kế toán MISA meInvoice
            </Typography>
          </Box>
        </Box>
        <IconButton onClick={onClose} size="small">
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers sx={{ p: 0 }}>
        {/* Banner Title & Instructions strictly from MISA Image */}
        <Box sx={{ bgcolor: '#BAE6FD', p: 1.5, borderBottom: '1px solid #7DD3FC' }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#0369A1' }}>
            File mẫu danh sách hóa đơn để nhập vào phần mềm
          </Typography>
        </Box>

        <Box sx={{ bgcolor: '#FFEDD5', p: 1.5, borderBottom: '1px solid #FED7AA' }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#C2410C', mb: 0.5 }}>
            Hướng dẫn:
          </Typography>
          <Typography variant="caption" sx={{ color: '#9A3412', display: 'block' }}>
            - Điền dữ liệu hóa đơn cần lập trên phần mềm vào các cột tương ứng trên file này
          </Typography>
          <Typography variant="caption" sx={{ color: '#9A3412', display: 'block' }}>
            - Các cột có dấu (*) là những cột bắt buộc
          </Typography>
          <Typography variant="caption" sx={{ color: '#DC2626', fontWeight: 700, display: 'block' }}>
            - Tại cột Tiền thuế GTGT cần nhập tổng tiền thuế của hóa đơn (chỉ cần nhập dữ liệu tại dòng đầu tiên của hóa đơn tương ứng)
          </Typography>
          <Typography variant="caption" sx={{ color: '#9A3412', display: 'block' }}>
            - Nếu muốn nhập thêm thông tin khác, người dùng có thể tự thêm cột trên file này (VD: Mã khách hàng, Mã hàng, Tỷ lệ chiết khấu,...)
          </Typography>
          <Typography variant="caption" sx={{ color: '#9A3412', display: 'block' }}>
            - Các dòng dữ liệu phía dưới chỉ là ví dụ minh họa
          </Typography>
        </Box>

        {/* Spreadsheet Grid */}
        <TableContainer component={Paper} elevation={0} sx={{ maxHeight: '60vh' }}>
          <Table stickyHeader size="small" sx={{ minWidth: 1550 }}>
            <TableHead>
              <TableRow>
                <TableCell sx={{ bgcolor: '#E0E7FF', color: '#1E1B4B', fontWeight: 800, width: 140, textAlign: 'center' }}>
                  Số thứ tự hóa đơn (*)
                </TableCell>
                <TableCell sx={{ bgcolor: '#E0E7FF', color: '#1E1B4B', fontWeight: 800, width: 110 }}>
                  Ngày hóa đơn
                </TableCell>
                <TableCell sx={{ bgcolor: '#E0E7FF', color: '#1E1B4B', fontWeight: 800, width: 130 }}>
                  Tên khách hàng
                </TableCell>
                <TableCell sx={{ bgcolor: '#E0E7FF', color: '#1E1B4B', fontWeight: 800, minWidth: 200 }}>
                  Địa chỉ
                </TableCell>
                <TableCell sx={{ bgcolor: '#E0E7FF', color: '#1E1B4B', fontWeight: 800, width: 130 }}>
                  Mã số thuế
                </TableCell>
                <TableCell sx={{ bgcolor: '#E0E7FF', color: '#1E1B4B', fontWeight: 800, width: 150 }}>
                  Người mua hàng
                </TableCell>
                <TableCell sx={{ bgcolor: '#E0E7FF', color: '#1E1B4B', fontWeight: 800, width: 130 }}>
                  CCCD
                </TableCell>
                <TableCell sx={{ bgcolor: '#E0E7FF', color: '#1E1B4B', fontWeight: 800, width: 90 }}>
                  Email
                </TableCell>
                <TableCell sx={{ bgcolor: '#E0E7FF', color: '#1E1B4B', fontWeight: 800, width: 120 }}>
                  Hình thức thanh toán
                </TableCell>
                <TableCell sx={{ bgcolor: '#E0E7FF', color: '#1E1B4B', fontWeight: 800, width: 110, textAlign: 'center' }}>
                  Thuế suất GTGT (%)
                </TableCell>
                <TableCell sx={{ bgcolor: '#E0E7FF', color: '#DC2626', fontWeight: 800, width: 120, textAlign: 'right' }}>
                  Tiền thuế GTGT
                </TableCell>
                <TableCell sx={{ bgcolor: '#FEF08A', color: '#854D0E', fontWeight: 800, minWidth: 280 }}>
                  Tên hàng hóa/dịch vụ (*)
                </TableCell>
                <TableCell sx={{ bgcolor: '#FEF08A', color: '#854D0E', fontWeight: 800, width: 65, textAlign: 'center' }}>
                  ĐVT
                </TableCell>
                <TableCell sx={{ bgcolor: '#FEF08A', color: '#854D0E', fontWeight: 800, width: 75, textAlign: 'center' }}>
                  Số lượng
                </TableCell>
                <TableCell sx={{ bgcolor: '#FEF08A', color: '#854D0E', fontWeight: 800, width: 110, textAlign: 'right' }}>
                  Đơn giá
                </TableCell>
                <TableCell sx={{ bgcolor: '#FEF08A', color: '#854D0E', fontWeight: 800, width: 120, textAlign: 'right' }}>
                  Thành tiền
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {misaRows.map((r, idx) => {
                const isLine2 = r.tenHangHoaDichVu === 'Thù lao';
                return (
                  <TableRow
                    key={idx}
                    sx={{
                      bgcolor: isLine2 ? '#F8FAFC' : '#FFFFFF',
                      '&:hover': { bgcolor: isLine2 ? '#F1F5F9' : '#F0F9FF' },
                    }}
                  >
                    <TableCell sx={{ textAlign: 'center', fontWeight: isLine2 ? 400 : 700, color: '#0F172A' }}>
                      {r.stt}
                    </TableCell>
                    <TableCell sx={{ fontSize: '0.8rem', color: '#475569' }}>{r.ngayHoaDon}</TableCell>
                    <TableCell sx={{ fontSize: '0.8rem', color: r.tenKhachHang ? '#0369A1' : '#64748B', fontWeight: r.tenKhachHang ? 700 : 400 }}>
                      {r.tenKhachHang}
                    </TableCell>
                    <TableCell sx={{ fontSize: '0.8rem', color: '#334155' }}>{r.diaChi}</TableCell>
                    <TableCell sx={{ fontSize: '0.8rem', fontWeight: 600, color: '#0369A1' }}>{r.maSoThue}</TableCell>
                    <TableCell sx={{ fontSize: '0.82rem', fontWeight: r.nguoiMuaHang ? 700 : 400, color: '#0F172A' }}>{r.nguoiMuaHang}</TableCell>
                    <TableCell sx={{ fontSize: '0.8rem', fontWeight: 600, color: '#0369A1' }}>{r.cccd}</TableCell>
                    <TableCell sx={{ fontSize: '0.8rem', color: '#64748B' }}>{r.email}</TableCell>
                    <TableCell sx={{ fontSize: '0.8rem', color: '#475569' }}>{r.hinhThucTT}</TableCell>
                    <TableCell sx={{ textAlign: 'center', fontSize: '0.8rem', fontWeight: 600 }}>
                      {r.thueSuat ? `${r.thueSuat}` : ''}
                    </TableCell>
                    <TableCell sx={{ textAlign: 'right', fontSize: '0.82rem', fontWeight: 700, color: '#DC2626' }}>
                      {r.tienThueGTGT ? `${formatNumber(r.tienThueGTGT)}` : ''}
                    </TableCell>
                    <TableCell>
                      {isLine2 ? (
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          <Chip
                            size="small"
                            label="DÒNG 2"
                            sx={{ height: 18, fontSize: '0.62rem', fontWeight: 700, bgcolor: '#FEF3C7', color: '#B45309' }}
                          />
                          <Typography variant="body2" sx={{ fontWeight: 700, color: '#B45309' }}>
                            {r.tenHangHoaDichVu}
                          </Typography>
                        </Box>
                      ) : (
                        <Box>
                          <Chip
                            size="small"
                            label="DÒNG 1"
                            sx={{ height: 18, fontSize: '0.62rem', fontWeight: 700, bgcolor: '#E0F2FE', color: '#0369A1', mb: 0.5 }}
                          />
                          <Typography variant="body2" sx={{ fontWeight: 600, color: '#0F172A', fontSize: '0.82rem' }}>
                            {r.tenHangHoaDichVu}
                          </Typography>
                        </Box>
                      )}
                    </TableCell>
                    <TableCell sx={{ textAlign: 'center', fontSize: '0.8rem' }}>{r.dvt}</TableCell>
                    <TableCell sx={{ textAlign: 'center', fontSize: '0.8rem' }}>{r.soLuong}</TableCell>
                    <TableCell sx={{ textAlign: 'right', fontWeight: 700, fontSize: '0.82rem' }}>
                      {formatNumber(r.donGia)}
                    </TableCell>
                    <TableCell sx={{ textAlign: 'right', fontWeight: 700, color: '#15803D', fontSize: '0.82rem' }}>
                      {formatNumber(r.thanhTien)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      </DialogContent>

      <DialogActions sx={{ px: 3, py: 2, display: 'flex', justifyContent: 'space-between' }}>
        <Alert severity="success" sx={{ py: 0.25, px: 1.5, '& .MuiAlert-message': { fontSize: '0.78rem', fontWeight: 600 } }}>
          File Excel tạo ra nhập được trực tiếp vào MISA meInvoice không báo lỗi
        </Alert>

        <Box sx={{ display: 'flex', gap: 1.5 }}>
          <Button onClick={onClose} sx={{ textTransform: 'none', color: '#64748B' }}>
            Đóng
          </Button>
          <Button
            variant="contained"
            startIcon={<DownloadIcon />}
            onClick={handleExport}
            disabled={items.length === 0}
            sx={{
              bgcolor: '#2E7D32',
              fontWeight: 700,
              textTransform: 'none',
              px: 3,
              borderRadius: 2,
              boxShadow: '0 4px 12px rgba(46, 125, 50, 0.25)',
              '&:hover': { bgcolor: '#1B5E20' },
            }}
          >
            Tải file Excel MISA (.xlsx)
          </Button>
        </Box>
      </DialogActions>
    </Dialog>
  );
};
