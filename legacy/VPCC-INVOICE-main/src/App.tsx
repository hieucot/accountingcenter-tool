import React, { useState, useEffect, useRef } from 'react';
import {
  ThemeProvider,
  createTheme,
  CssBaseline,
  Box,
  Container,
  Grid,
  Snackbar,
  Alert,
  Stack,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Typography,
  Paper,
} from '@mui/material';
import KeyIcon from '@mui/icons-material/Key';
import { Header } from './components/Header';
import { StatsCards } from './components/StatsCards';
import { ImageUploader } from './components/ImageUploader';
import { DossierForm } from './components/DossierForm';
import { InvoiceQueueTable } from './components/InvoiceQueueTable';
import { ExcelPreviewModal } from './components/ExcelPreviewModal';
import { EditDossierDialog } from './components/EditDossierDialog';
import { GeminiKeyDialog } from './components/GeminiKeyDialog';
import { UserGuideModal } from './components/UserGuideModal';
import { InvoiceItem, InvoiceLineItem } from './types';
import { getTodayFormatted, standardizeContractDesc, cleanPersonName, cleanAddress } from './utils/formatters';
import { exportInvoicesToExcel } from './utils/excelExport';
import { getFullSampleItems } from './utils/sampleData';
import { optimizeImageForOcr } from './utils/imageOptimizer';

const theme = createTheme({
  typography: {
    fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  },
  palette: {
    primary: {
      main: '#0288D1', // Soft Azure
      light: '#F0F9FF',
      dark: '#01579B',
      contrastText: '#FFFFFF',
    },
    secondary: {
      main: '#D97706',
    },
    success: {
      main: '#16A34A', // Soft Emerald Green
    },
    background: {
      default: '#F8FAFC',
      paper: '#FFFFFF',
    },
    text: {
      primary: '#0F172A',
      secondary: '#64748B',
    },
  },
  shape: {
    borderRadius: 8,
  },
});

const STORAGE_KEY = 'notary_invoice_items_v2';
const GEMINI_KEY_STORAGE = 'gemini_custom_api_key_v1';

export default function App() {
  // Queue items list
  const [items, setItems] = useState<InvoiceItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.warn('Failed to parse saved items', e);
    }
    return [];
  });

  // Form input states
  const [name, setName] = useState('');
  const [cccd, setCccd] = useState('');
  const [address, setAddress] = useState('');
  const [contractTypeDesc, setContractTypeDesc] = useState('');
  const [isCompany, setIsCompany] = useState(false);
  const [companyName, setCompanyName] = useState('');
  const [companyTaxCode, setCompanyTaxCode] = useState('');
  const [companyAddress, setCompanyAddress] = useState('');
  const [notaryFee, setNotaryFee] = useState<number>(500000);
  const [serviceFee, setServiceFee] = useState<number>(200000);
  const [serviceFeeQty, setServiceFeeQty] = useState<number>(1);
  const [vatRate, setVatRate] = useState<number>(8);
  const [notes, setNotes] = useState('');
  const [lineItems, setLineItems] = useState<InvoiceLineItem[]>([]);


  // Custom Gemini Key State
  const [geminiApiKey, setGeminiApiKey] = useState<string>(() => {
    try {
      return localStorage.getItem(GEMINI_KEY_STORAGE) || '';
    } catch {
      return '';
    }
  });

  // Processing states
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [rawBase64, setRawBase64] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string>('image/jpeg');
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [hasExtractedData, setHasExtractedData] = useState(false);
  const [candidateParties, setCandidateParties] = useState<Array<{ name: string; cccd?: string; address?: string; role?: string }>>([]);
  const ocrAbortControllerRef = useRef<AbortController | null>(null);
  const lastPasteTimestampRef = useRef<number>(0);

  // Modals
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [previewItems, setPreviewItems] = useState<InvoiceItem[]>([]);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [selectedEditItem, setSelectedEditItem] = useState<InvoiceItem | null>(null);
  const [geminiKeyModalOpen, setGeminiKeyModalOpen] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [showFullTextModal, setShowFullTextModal] = useState(false);
  const [userGuideOpen, setUserGuideOpen] = useState(false);

  // Notifications
  const [toast, setToast] = useState<{ open: boolean; message: string; severity: 'success' | 'info' | 'warning' | 'error' }>({
    open: false,
    message: '',
    severity: 'info',
  });

  const showToast = (message: string, severity: 'success' | 'info' | 'warning' | 'error' = 'info') => {
    setToast({ open: true, message, severity });
  };

  // Mandate Gemini API Key modal on initial load if missing
  useEffect(() => {
    if (!geminiApiKey) {
      setGeminiKeyModalOpen(true);
    }
  }, []);

  // Persist items cleanly in localStorage without quota limits (dossiers are never lost)
  useEffect(() => {
    try {
      // Store compact version (exclude giant full-res base64 image strings > 25KB to prevent QuotaExceededError)
      const sanitized = items.map((item) => {
        const thumb = item.imageThumbnail && item.imageThumbnail.length > 25000 ? undefined : item.imageThumbnail;
        return { ...item, imageThumbnail: thumb };
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
    } catch (e) {
      console.warn('Failed to save items to localStorage, retrying text-only:', e);
      try {
        const textOnly = items.map(({ imageThumbnail, ...rest }) => rest);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(textOnly));
      } catch (err2) {
        console.error('Critical localStorage error:', err2);
      }
    }
  }, [items]);

  // Save Gemini API key
  const handleSaveGeminiKey = (key: string) => {
    setGeminiApiKey(key);
    try {
      localStorage.setItem(GEMINI_KEY_STORAGE, key);
      showToast('Đã lưu Gemini API Key thành công!', 'success');
    } catch (e) {
      console.warn('Failed to save Gemini API key', e);
    }
  };

  // Handle Image Upload / Paste with Super-Fast Client-side Optimization
  const handleImageSelected = async (sourceData: string | File | Blob, mime: string) => {
    if (!geminiApiKey) {
      showToast('Yêu cầu bắt buộc: Vui lòng nhập và lưu API Key Gemini trước khi bóc tách hồ sơ.', 'warning');
      setGeminiKeyModalOpen(true);
      return;
    }

    // Instant preview feedback for user
    if (sourceData instanceof Blob) {
      try {
        const instantUrl = URL.createObjectURL(sourceData);
        setImagePreview(instantUrl);
      } catch (_) {}
    } else if (typeof sourceData === 'string' && sourceData.startsWith('data:')) {
      setImagePreview(sourceData);
    }

    setIsProcessing(true);
    setStatusMessage('Đang nén & tối ưu hóa ảnh siêu tốc...');

    try {
      // Downsample 4K/8K photos to ~950px, compress to ~45KB-80KB for near-instant OCR
      const optimized = await optimizeImageForOcr(sourceData, 950, 0.78);
      setImagePreview(optimized.dataUrl);
      setRawBase64(optimized.base64);
      setImageMime(optimized.mimeType);
      runOcrExtraction(optimized.base64, optimized.mimeType);
    } catch (e) {
      console.warn('Image optimization skipped, falling back to raw:', e);
      if (typeof sourceData === 'string') {
        const cleanBase64 = sourceData.replace(/^data:[^;]+;base64,/, '');
        setRawBase64(cleanBase64);
        setImageMime(mime);
        setImagePreview(`data:${mime};base64,${cleanBase64}`);
        runOcrExtraction(cleanBase64, mime);
      } else {
        const reader = new FileReader();
        reader.onload = (event) => {
          const res = event.target?.result as string;
          if (res) {
            const clean = res.replace(/^data:[^;]+;base64,/, '');
            setRawBase64(clean);
            setImageMime(mime);
            setImagePreview(res);
            runOcrExtraction(clean, mime);
          }
        };
        reader.readAsDataURL(sourceData);
      }
    }
  };

  // Run AI OCR Extraction using Gemini Vision API
  const runOcrExtraction = async (base64Data: string, mime: string, customBuyerHint?: string) => {
    if (!geminiApiKey) {
      showToast('Yêu cầu bắt buộc: Vui lòng nhập và lưu API Key Gemini trước khi bóc tách hồ sơ.', 'warning');
      setGeminiKeyModalOpen(true);
      return;
    }
    setIsProcessing(true);

    const effectiveHint = customBuyerHint !== undefined
      ? customBuyerHint.trim()
      : (isCompany ? companyName.trim() : name.trim());

    const startMs = Date.now();
    const updateProgressText = () => {
      const elapsed = ((Date.now() - startMs) / 1000).toFixed(1);
      if (effectiveHint) {
        setStatusMessage(`AI đang tìm số CCCD & địa chỉ của "${effectiveHint}" (${elapsed}s)...`);
      } else {
        setStatusMessage(`AI đang phân tích & đọc thông tin hợp đồng (${elapsed}s)...`);
      }
    };
    updateProgressText();
    const progressInterval = setInterval(updateProgressText, 250);

    // Cancel any previous pending OCR request
    if (ocrAbortControllerRef.current) {
      ocrAbortControllerRef.current.abort();
    }
    const abortController = new AbortController();
    ocrAbortControllerRef.current = abortController;

    try {
      const response = await fetch('/api/extract-dossier', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: abortController.signal,
        body: JSON.stringify({
          imageBase64: base64Data,
          mimeType: mime,
          apiKey: geminiApiKey || undefined,
          buyerNameHint: effectiveHint || undefined,
        }),
      });

      const responseText = await response.text();
      let data: any;
      try {
        data = JSON.parse(responseText);
      } catch {
        console.error('Server returned non-JSON response:', responseText.slice(0, 300));
        throw new Error('Máy chủ phản hồi không hợp lệ. Vui lòng thử lại với ảnh dung lượng nhỏ hơn hoặc nhập thông tin thủ công.');
      }

      if (!response.ok || (data && data.success === false)) {
        throw new Error(data?.error || `Lỗi máy chủ (${response.status})`);
      }

      const ext = data?.extracted || data?.data;
      if (ext) {
        const extractedName = (ext.name || '').trim();
        const extractedCode = (ext.cccd || '').trim();
        const extractedAddr = (ext.address || ext.raw_address || '').trim();
        const extractedCompanyName = (ext.companyName || '').trim();
        const extractedCompanyTax = (ext.companyTaxCode || '').trim();
        const extractedCompanyAddr = (ext.companyAddress || '').trim();
        const extractedBuyerPerson = (ext.buyerPersonName || '').trim();

        // Check if the extracted entity is a company/organization
        const upperName = extractedName.toUpperCase();
        const looksLikeCompany =
          Boolean(ext.isCompany) ||
          Boolean(extractedCompanyName) ||
          upperName.includes('CÔNG TY') ||
          upperName.includes('TNHH') ||
          upperName.includes('CỔ PHẦN') ||
          upperName.includes('DOANH NGHIỆP') ||
          upperName.includes('CHI NHÁNH');

        // Only switch to company mode if user is already in company mode, OR if user didn't enter a personal name and document is explicitly a company
        const shouldBeCompany = isCompany || (looksLikeCompany && !name.trim());

        if (shouldBeCompany) {
          setIsCompany(true);
          const finalCName = extractedCompanyName || (looksLikeCompany ? extractedName : '') || companyName;
          const finalCTax = extractedCompanyTax || (looksLikeCompany ? extractedCode : '') || companyTaxCode;
          const finalCAddr = extractedCompanyAddr || (looksLikeCompany ? extractedAddr : '') || companyAddress;
          const finalBPerson = extractedBuyerPerson || (!looksLikeCompany ? extractedName : '') || name;

          if (finalCName) setCompanyName(finalCName.toUpperCase());
          if (finalCTax) setCompanyTaxCode(finalCTax);
          if (finalCAddr) setCompanyAddress(cleanAddress(finalCAddr));
          if (finalBPerson) setName(cleanPersonName(finalBPerson));
          if (!looksLikeCompany && extractedCode) setCccd(extractedCode);
          if (!looksLikeCompany && extractedAddr) setAddress(cleanAddress(extractedAddr));
        } else {
          // Strictly 1-person personal mode
          setIsCompany(false);
          if (extractedName) setName(cleanPersonName(extractedName));
          if (extractedCode) setCccd(extractedCode);
          if (extractedAddr) setAddress(cleanAddress(extractedAddr));
        }

        if (ext.contract_type_desc) setContractTypeDesc(standardizeContractDesc(ext.contract_type_desc));

        if (ext.lineItems && Array.isArray(ext.lineItems) && ext.lineItems.length > 0) {
          setLineItems(ext.lineItems.map((l: any, idx: number) => ({
            id: `line-${idx}-${Date.now()}`,
            description: l.description || 'Dịch vụ công chứng',
            unit: l.unit || 'Bộ',
            quantity: Number(l.quantity) || 1,
            unitPrice: Number(l.unitPrice) || Number(l.amount) || 0,
            amount: Number(l.amount) || (Number(l.quantity) || 1) * (Number(l.unitPrice) || 0),
            isServiceFee: Boolean(l.isServiceFee),
          })));
        } else {
          setLineItems([]);
        }

        if (ext.candidateParties && Array.isArray(ext.candidateParties)) {
          setCandidateParties(ext.candidateParties.map((p: any) => ({
            ...p,
            name: cleanPersonName(p.name),
            address: cleanAddress(p.address || ''),
          })));
        } else {
          setCandidateParties([]);
        }

        setHasExtractedData(true);
        const durationSec = ((Date.now() - startMs) / 1000).toFixed(1);
        if (effectiveHint) {
          showToast(`Đã tìm thấy CCCD & địa chỉ của "${effectiveHint}" (${durationSec}s)!`, 'success');
        } else {
          showToast(`Đã bóc tách thông tin hợp đồng thành công (${durationSec}s)!`, 'success');
        }
      } else {
        throw new Error('Không nhận được dữ liệu trích xuất từ AI.');
      }
    } catch (err: any) {
      if (err.name === 'AbortError') {
        // Request was cancelled by a newer image paste, silently ignore
        return;
      }
      console.error('OCR Extraction Error:', err);
      showToast(err.message || 'Lỗi bóc tách AI. Vui lòng nhập thông tin thủ công.', 'warning');
    } finally {
      clearInterval(progressInterval);
      if (ocrAbortControllerRef.current === abortController) {
        setIsProcessing(false);
        setStatusMessage('');
      }
    }
  };

  // Global Ctrl+V / Cmd+V paste listener (optimized, single execution with debounce)
  useEffect(() => {
    const handleGlobalPaste = (e: ClipboardEvent) => {
      // Don't intercept paste if user is typing in an input or textarea
      const activeElement = document.activeElement;
      const isInput =
        activeElement?.tagName === 'INPUT' ||
        activeElement?.tagName === 'TEXTAREA' ||
        activeElement?.getAttribute('contenteditable') === 'true';

      if (isInput) return;

      const clipboardItems = e.clipboardData?.items;
      if (!clipboardItems) return;

      // Prevent duplicate triggers within 600ms
      const now = Date.now();
      if (now - lastPasteTimestampRef.current < 600) {
        return;
      }

      for (let i = 0; i < clipboardItems.length; i++) {
        const item = clipboardItems[i];
        if (item.type.indexOf('image') !== -1) {
          e.preventDefault();
          const blob = item.getAsFile();
          if (blob) {
            lastPasteTimestampRef.current = now;
            handleImageSelected(blob, blob.type || 'image/jpeg');
            showToast('Đã nhận ảnh dán từ Clipboard!', 'info');
            break; // Stop immediately to prevent multiple triggers from multi-mime clipboard data
          }
        }
      }
    };

    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [geminiApiKey]);

  // Add Dossier to Queue (supports both Individual & Company)
  const handleAddDossier = () => {
    if (!geminiApiKey) {
      showToast('Yêu cầu bắt buộc: Vui lòng nhập và lưu Gemini API Key trước khi sử dụng.', 'warning');
      setGeminiKeyModalOpen(true);
      return;
    }
    const isComp = Boolean(isCompany);
    const activeCompanyName = companyName.trim().toUpperCase();
    const activePersonName = name.trim().toUpperCase();
    
    // For Company: Tên Công ty / Đơn vị luôn là activeCompanyName (hoặc fallback activePersonName nếu người dùng nhập nhầm ô)
    const finalCompanyName = isComp ? (activeCompanyName || activePersonName) : '';
    const finalDisplayName = isComp ? finalCompanyName : activePersonName;
    const activeCode = isComp ? (companyTaxCode.trim() || cccd.trim()) : cccd.trim();
    const activeAddress = isComp ? (companyAddress.trim() || address.trim()) : address.trim();

    if (isComp) {
      if (!finalCompanyName) {
        showToast('Vui lòng nhập Tên Công ty / Tổ chức.', 'warning');
        return;
      }
      if (!activeCode) {
        showToast('Vui lòng nhập Mã số thuế công ty.', 'warning');
        return;
      }
      if (!activeAddress) {
        showToast('Vui lòng nhập Địa chỉ trụ sở công ty.', 'warning');
        return;
      }
    } else {
      if (!activePersonName) {
        showToast('Vui lòng nhập họ tên người mua hàng.', 'warning');
        return;
      }
      if (!activeCode) {
        showToast('Vui lòng nhập số CCCD.', 'warning');
        return;
      }
      if (!activeAddress) {
        showToast('Vui lòng nhập địa chỉ thường trú.', 'warning');
        return;
      }
    }

    if (!contractTypeDesc.trim()) {
      showToast('Vui lòng nhập nội dung hàng hóa / dịch vụ công chứng.', 'warning');
      return;
    }

    const newItem: InvoiceItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      stt: items.length + 1,
      date: getTodayFormatted(),
      // Tên hiển thị: Nếu là công ty, ĐẢM BẢO lưu Tên Công ty (không lưu tên cá nhân vào name)
      name: finalDisplayName,
      cccd: activeCode,
      address: activeAddress,
      contractTypeDesc: standardizeContractDesc(contractTypeDesc.trim()),
      notaryFee: Number(notaryFee) || 0,
      serviceFee: Number(serviceFee) || 0,
      vatRate: Number(vatRate) || 8,
      imageThumbnail: imagePreview || undefined,
      notes: notes.trim() || undefined,
      createdAt: Date.now(),
      isCompany: isComp,
      companyName: isComp ? finalCompanyName : undefined,
      companyTaxCode: isComp ? activeCode : undefined,
      companyAddress: isComp ? activeAddress : undefined,
      buyerPersonName: isComp ? (activePersonName || undefined) : undefined,
      serviceFeeQty: Number(serviceFeeQty) || 1,
      lineItems: lineItems && lineItems.length > 0 ? lineItems : undefined,
    };

    setItems((prev) => [newItem, ...prev]);
    showToast(isComp ? `Đã thêm hóa đơn Công ty "${finalCompanyName}" vào hàng đợi!` : 'Đã thêm hồ sơ vào hàng đợi hóa đơn MISA!', 'success');

    // Automatically close the full text preview popup if it was open
    setShowFullTextModal(false);

    // Reset form for next entry
    setName('');
    setCccd('');
    setAddress('');
    setCompanyName('');
    setCompanyTaxCode('');
    setCompanyAddress('');
    setContractTypeDesc('');
    setNotes('');
    setServiceFeeQty(1);
    setLineItems([]);
    setImagePreview(null);
    setRawBase64(null);
    setHasExtractedData(false);
  };

  // Delete Item
  const handleDeleteItem = (id: string) => {
    setItems((prev) => {
      const updated = prev.filter((item) => item.id !== id);
      return updated.map((item, idx) => ({ ...item, stt: idx + 1 }));
    });
    showToast('Đã xóa hồ sơ khỏi hàng đợi.', 'info');
  };

  // Clear All
  const handleClearAll = () => {
    setClearConfirmOpen(true);
  };

  const confirmClearAll = () => {
    setItems([]);
    setClearConfirmOpen(false);
    showToast('Đã xóa toàn bộ hàng đợi.', 'info');
  };

  // Duplicate Item
  const handleDuplicateItem = (item: InvoiceItem) => {
    const duplicated: InvoiceItem = {
      ...item,
      id: `item-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      stt: items.length + 1,
      createdAt: Date.now(),
    };
    setItems((prev) => [duplicated, ...prev]);
    showToast('Đã nhân bản hồ sơ thành công!', 'success');
  };

  // Edit Item modal trigger
  const handleOpenEdit = (item: InvoiceItem) => {
    setSelectedEditItem(item);
    setEditModalOpen(true);
  };

  // Save Edited Item
  const handleSaveEdit = (updatedItem: InvoiceItem) => {
    setItems((prev) => prev.map((item) => (item.id === updatedItem.id ? updatedItem : item)));
    setEditModalOpen(false);
    setSelectedEditItem(null);
    showToast('Đã cập nhật thông tin hồ sơ thành công!', 'success');
  };



  // Delete Multiple Items (selected)
  const handleDeleteMultiple = (ids: string[]) => {
    if (ids.length === 0) return;
    setItems((prev) => {
      const updated = prev.filter((item) => !ids.includes(item.id));
      return updated.map((item, idx) => ({ ...item, stt: idx + 1 }));
    });
    showToast(`Đã xóa ${ids.length} hồ sơ đã chọn khỏi hàng đợi.`, 'info');
  };

  // Export to Excel (supports exporting selected items or all items)
  const handleExportExcel = (customItems?: InvoiceItem[]) => {
    const target = customItems && customItems.length > 0 ? customItems : items;
    if (target.length === 0) {
      showToast('Không có hồ sơ nào để xuất Excel.', 'warning');
      return;
    }
    try {
      exportInvoicesToExcel(target);
      showToast(
        customItems && customItems.length > 0 && customItems.length < items.length
          ? `Đã xuất ${customItems.length} hồ sơ đã chọn ra file Excel MISA!`
          : `Đã xuất toàn bộ ${items.length} hồ sơ ra file Excel MISA meInvoice!`,
        'success'
      );
    } catch (err: any) {
      showToast(err.message || 'Lỗi xuất file Excel.', 'error');
    }
  };

  // Open Preview for specific items or all
  const handleOpenPreview = (customItems?: InvoiceItem[]) => {
    const target = customItems && customItems.length > 0 ? customItems : items;
    setPreviewItems(target);
    setPreviewModalOpen(true);
  };

  const dossierFormComponent = (
    <DossierForm
      name={name}
      setName={setName}
      cccd={cccd}
      setCccd={setCccd}
      address={address}
      setAddress={setAddress}
      contractTypeDesc={contractTypeDesc}
      setContractTypeDesc={setContractTypeDesc}
      notaryFee={notaryFee}
      setNotaryFee={setNotaryFee}
      serviceFee={serviceFee}
      setServiceFee={setServiceFee}
      serviceFeeQty={serviceFeeQty}
      setServiceFeeQty={setServiceFeeQty}
      lineItems={lineItems}
      setLineItems={setLineItems}
      vatRate={vatRate}
      setVatRate={setVatRate}
      notes={notes}
      setNotes={setNotes}
      onAddDossier={handleAddDossier}
      hasExtractedData={hasExtractedData}
      isCompany={isCompany}
      setIsCompany={setIsCompany}
      companyName={companyName}
      setCompanyName={setCompanyName}
      companyTaxCode={companyTaxCode}
      setCompanyTaxCode={setCompanyTaxCode}
      companyAddress={companyAddress}
      setCompanyAddress={setCompanyAddress}
      hasImage={Boolean(rawBase64)}
      isProcessing={isProcessing}
      candidateParties={candidateParties}
      onSelectCandidate={(p) => {
        setIsCompany(false);
        const cleanName = cleanPersonName(p.name);
        const cleanAddr = cleanAddress(p.address || '');
        setName(cleanName);
        if (p.cccd) setCccd(p.cccd.trim());
        if (cleanAddr) setAddress(cleanAddr);
        showToast(`Đã chọn người xuất hóa đơn: ${cleanName}`, 'info');
      }}
      onReExtractByName={(targetName) => {
        if (rawBase64) {
          runOcrExtraction(rawBase64, imageMime, targetName);
        } else {
          showToast('Vui lòng dán hoặc tải ảnh hợp đồng lên trước khi bóc tách theo tên.', 'warning');
        }
      }}
    />
  );

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', bgcolor: '#F8FAFC' }}>
        {/* Header */}
        <Header
          onOpenPreview={() => setPreviewModalOpen(true)}
          itemCount={items.length}
          onOpenGeminiKeyDialog={() => setGeminiKeyModalOpen(true)}
          hasCustomKey={Boolean(geminiApiKey)}
          onOpenUserGuide={() => setUserGuideOpen(true)}
        />

        {/* Main Content Layout */}
        <Container maxWidth="xl" sx={{ flex: 1, py: 3 }}>
          {/* Key Requirement Banner */}
          {!geminiApiKey && (
            <Paper
              elevation={0}
              sx={{
                mb: 3,
                p: 2,
                bgcolor: '#FFFBEB',
                border: '1.5px solid #FCD34D',
                borderRadius: 2.5,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 2,
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Box
                  sx={{
                    width: 40,
                    height: 40,
                    borderRadius: 2,
                    bgcolor: '#FEF3C7',
                    color: '#D97706',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <KeyIcon fontSize="small" />
                </Box>
                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#92400E' }}>
                    Yêu cầu bắt buộc: Chưa nhập Gemini API Key
                  </Typography>
                  <Typography variant="body2" sx={{ color: '#78350F', fontSize: '0.83rem' }}>
                    Bạn cần nhập Gemini API Key cá nhân để mở khóa tính năng bóc tách OCR AI cho hợp đồng và CCCD.
                  </Typography>
                </Box>
              </Box>
              <Button
                variant="contained"
                size="small"
                onClick={() => setGeminiKeyModalOpen(true)}
                startIcon={<KeyIcon />}
                sx={{
                  bgcolor: '#D97706',
                  color: '#FFFFFF',
                  fontWeight: 700,
                  textTransform: 'none',
                  borderRadius: 2,
                  boxShadow: 'none',
                  '&:hover': { bgcolor: '#B45309' },
                }}
              >
                Nhập Gemini Key ngay
              </Button>
            </Paper>
          )}

          <Box sx={{ mb: 3 }}>
            <StatsCards items={items} />
          </Box>

          <Stack spacing={4}>
            {/* Top Section: Image Uploader (Ô dán ảnh) => Mục 1 & Mục 2 (DossierForm) */}
            <Grid container spacing={3} sx={{ display: 'flex', alignItems: 'stretch' }}>
              <Grid size={{ xs: 12, md: 6, lg: 6 }} sx={{ display: 'flex' }}>
                <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                  <ImageUploader
                    imagePreview={imagePreview}
                    isProcessing={isProcessing}
                    statusMessage={statusMessage}
                    onImageSelected={handleImageSelected}
                    onClearImage={() => {
                      setImagePreview(null);
                      setRawBase64(null);
                      setHasExtractedData(false);
                    }}
                    onExtractTrigger={() => {
                      if (rawBase64) runOcrExtraction(rawBase64, imageMime);
                    }}
                    geminiApiKey={geminiApiKey || undefined}
                    onApplyToField={(field, text) => {
                      const trimmed = text.trim();
                      if (field === 'name') {
                        if (isCompany) {
                          if (!companyName) setCompanyName(trimmed.toUpperCase());
                          else setName(trimmed.toUpperCase());
                        } else {
                          setName(trimmed.toUpperCase());
                        }
                      } else if (field === 'cccd') {
                        if (isCompany) {
                          setCompanyTaxCode(trimmed);
                        } else {
                          const digits = trimmed.replace(/\D/g, '');
                          setCccd(digits || trimmed);
                        }
                      } else if (field === 'address') {
                        if (isCompany) setCompanyAddress(trimmed);
                        else setAddress(trimmed);
                      } else if (field === 'contractTypeDesc') {
                        setContractTypeDesc(trimmed);
                      }
                      setHasExtractedData(true);
                    }}
                    dossierFormSlot={dossierFormComponent}
                    showFullTextModal={showFullTextModal}
                    onOpenFullTextModal={() => setShowFullTextModal(true)}
                    onCloseFullTextModal={() => setShowFullTextModal(false)}
                  />
                </Box>
              </Grid>
              <Grid size={{ xs: 12, md: 6, lg: 6 }} sx={{ display: 'flex' }}>
                <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                  {dossierFormComponent}
                </Box>
              </Grid>
            </Grid>

            {/* Bottom Section: Invoice Queue Table (Bảng hàng đợi nằm dưới cùng) */}
            <Box>
              <InvoiceQueueTable
                items={items}
                onEdit={handleOpenEdit}
                onDelete={handleDeleteItem}
                onDeleteMultiple={handleDeleteMultiple}
                onDuplicate={handleDuplicateItem}
                onClearAll={handleClearAll}
                onExportExcel={handleExportExcel}
                onOpenPreview={handleOpenPreview}
                onOpenUserGuide={() => setUserGuideOpen(true)}
              />
            </Box>
          </Stack>
        </Container>

        {/* Modals */}
        <ExcelPreviewModal
          open={previewModalOpen}
          onClose={() => setPreviewModalOpen(false)}
          items={previewItems.length > 0 ? previewItems : items}
        />

        {editModalOpen && selectedEditItem && (
          <EditDossierDialog
            open={editModalOpen}
            item={selectedEditItem}
            onClose={() => {
              setEditModalOpen(false);
              setSelectedEditItem(null);
            }}
            onSave={handleSaveEdit}
          />
        )}

        <GeminiKeyDialog
          open={geminiKeyModalOpen}
          onClose={() => setGeminiKeyModalOpen(false)}
          apiKey={geminiApiKey}
          onSaveKey={handleSaveGeminiKey}
          isRequired={!geminiApiKey}
        />

        {/* User Guide & MISA Import Manual Dialog */}
        <UserGuideModal
          open={userGuideOpen}
          onClose={() => setUserGuideOpen(false)}
          onOpenSamplePreview={() => {
            setUserGuideOpen(false);
            handleOpenPreview(getFullSampleItems());
          }}
        />

        {/* Clear Confirmation Dialog */}
        <Dialog open={clearConfirmOpen} onClose={() => setClearConfirmOpen(false)} maxWidth="xs" fullWidth>
          <DialogTitle sx={{ fontWeight: 700, fontSize: '1rem' }}>Xác nhận xóa hàng đợi</DialogTitle>
          <DialogContent>
            <Typography variant="body2" sx={{ color: '#475569' }}>
              Bạn có chắc chắn muốn xóa toàn bộ {items.length} hồ sơ trong hàng đợi không? Thao tác này không thể hoàn tác.
            </Typography>
          </DialogContent>
          <DialogActions sx={{ p: 2, pt: 0 }}>
            <Button onClick={() => setClearConfirmOpen(false)} size="small" sx={{ textTransform: 'none', color: '#64748B' }}>
              Hủy bỏ
            </Button>
            <Button onClick={confirmClearAll} variant="contained" color="error" size="small" sx={{ textTransform: 'none', fontWeight: 600 }}>
              Xóa tất cả
            </Button>
          </DialogActions>
        </Dialog>

        {/* Toast Snackbar */}
        <Snackbar
          open={toast.open}
          autoHideDuration={4000}
          onClose={() => setToast((prev) => ({ ...prev, open: false }))}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        >
          <Alert
            onClose={() => setToast((prev) => ({ ...prev, open: false }))}
            severity={toast.severity}
            variant="filled"
            sx={{ width: '100%', fontWeight: 600, fontSize: '0.85rem' }}
          >
            {toast.message}
          </Alert>
        </Snackbar>
      </Box>
    </ThemeProvider>
  );
}
