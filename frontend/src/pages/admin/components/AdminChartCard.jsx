import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Image as ImageIcon, Loader2, Printer } from 'lucide-react';

function buildCalculatePayload(chart) {
  const inp = (chart && typeof chart.input_data === 'object' && chart.input_data) ? chart.input_data : {};
  const isSolar =
    chart?.loai_lich !== undefined
      ? chart.loai_lich !== 'am_lich'
      : (inp.isSolar !== undefined ? Boolean(inp.isSolar) : (inp.is_solar !== undefined ? Boolean(inp.is_solar) : true));
  const isLeap =
    chart?.thang_nhuan !== undefined
      ? Boolean(Number(chart.thang_nhuan))
      : Boolean(inp.isLeapMonthInput || inp.is_leap_month_input || false);

  return {
    name: chart?.ho_ten || inp.name || 'Vô Danh',
    gender: chart?.gioi_tinh || inp.gender || 'Nam',
    day: Number(chart?.ngay_sinh ?? inp.day ?? 1),
    month: Number(chart?.thang_sinh ?? inp.month ?? 1),
    year: Number(chart?.nam_sinh ?? inp.year ?? 2000),
    hour: Number(chart?.gio_sinh ?? inp.hour ?? 0),
    minute: Number(chart?.phut_sinh ?? inp.minute ?? 0),
    isSolar,
    is_solar: isSolar,
    isLeapMonthInput: isLeap,
    is_leap_month_input: isLeap,
    limitYear: Number(chart?.nam_xem_han ?? inp.limitYear ?? inp.limit_year ?? new Date().getFullYear()),
    limit_year: Number(chart?.nam_xem_han ?? inp.limitYear ?? inp.limit_year ?? new Date().getFullYear()),
  };
}

const NATIVE_W = 741;
const NATIVE_H = 1017;

function computeViewportFitWidth(maxWidth, showExportActions) {
  if (typeof window === 'undefined') return maxWidth;
  const chromeHeight = showExportActions ? 204 : 132;
  const availH = Math.max(280, window.innerHeight - chromeHeight);
  const availW = Math.max(280, window.innerWidth - 64);
  const widthFromHeight = Math.floor(availH * (NATIVE_W / NATIVE_H));
  return Math.max(280, Math.min(maxWidth, availW, widthFromHeight));
}

export default function AdminChartCard({ chart, showExportActions = true, maxWidth = 640, fitViewport = false }) {
  const iframeRef = useRef(null);
  const reqIdRef = useRef(0);
  const [iframeReady, setIframeReady] = useState(false);
  const [rendering, setRendering] = useState(true);
  const [fitWidth, setFitWidth] = useState(() =>
    fitViewport ? computeViewportFitWidth(maxWidth, showExportActions) : maxWidth,
  );
  const effectiveWidth = fitViewport ? fitWidth : maxWidth;
  const scale = effectiveWidth / NATIVE_W;
  const scaledHeight = Math.ceil(NATIVE_H * scale);
  const [renderError, setRenderError] = useState('');
  const [exportingFormat, setExportingFormat] = useState('');

  useEffect(() => {
    if (!fitViewport) return undefined;
    const handleResize = () => {
      setFitWidth(computeViewportFitWidth(maxWidth, showExportActions));
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [fitViewport, maxWidth, showExportActions]);

  const chartKey = useMemo(() => {
    if (!chart) return '';
    return JSON.stringify({
      code: chart.chart_code || '',
      ho_ten: chart.ho_ten || '',
      ngay: chart.ngay_sinh,
      thang: chart.thang_sinh,
      nam: chart.nam_sinh,
      gio: chart.gio_sinh,
      phut: chart.phut_sinh,
      gt: chart.gioi_tinh,
      lich: chart.loai_lich,
      nhuan: chart.thang_nhuan,
      han: chart.nam_xem_han,
    });
  }, [chart]);

  useEffect(() => {
    const onMessage = (e) => {
      if (!e.data || typeof e.data !== 'object') return;
      if (iframeRef.current && e.source !== iframeRef.current.contentWindow) return;

      if (e.data.type === 'TUVI_ADMIN_CARD_READY') {
        setIframeReady(true);
      } else if (e.data.type === 'TUVI_ADMIN_CARD_RENDERED') {
        setRendering(false);
        setRenderError('');
      } else if (e.data.type === 'TUVI_ADMIN_CARD_ERROR') {
        setRendering(false);
        setRenderError(e.data.message || 'Không thể lập lại lá số từ dữ liệu đã lưu.');
      } else if (e.data.type === 'TUVI_ADMIN_EXPORT_DONE') {
        setExportingFormat('');
        if (!e.data.ok && e.data.message) {
          setRenderError(e.data.message);
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    if (!iframeReady || !chart || !iframeRef.current?.contentWindow) return;
    setRendering(true);
    setRenderError('');
    const requestId = ++reqIdRef.current;
    const payload = buildCalculatePayload(chart);
    iframeRef.current.contentWindow.postMessage(
      {
        type: 'TUVI_ADMIN_RENDER_CHART',
        requestId,
        payload,
        chartCode: chart.chart_code || '',
      },
      '*',
    );
  }, [iframeReady, chartKey, chart]);

  const handleExport = (format) => {
    if (!iframeRef.current?.contentWindow || rendering || exportingFormat) return;
    setExportingFormat(format);
    setRenderError('');
    iframeRef.current.contentWindow.postMessage({ type: 'TUVI_ADMIN_EXPORT', format }, '*');
  };

  if (!chart) return null;

  return (
    <div className="adm-chart-card" style={{ width: effectiveWidth, maxWidth: '100%' }}>
      <div className="adm-chart-card-frame" style={{ width: effectiveWidth, height: scaledHeight }}>
        {rendering && (
          <div className="adm-chart-card-loading">
            <Loader2 size={22} className="adm-spin" />
            <span>Đang lập lại lá số {chart.chart_code || ''}…</span>
          </div>
        )}
        <iframe
          ref={iframeRef}
          src="/astrology-engine/laso-tuvi.html?view=admin-card&v=2475"
          title={`Lá số ${chart.ho_ten || ''} ${chart.chart_code || ''}`}
          className="adm-chart-card-iframe"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: NATIVE_W,
            height: NATIVE_H,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            opacity: rendering ? 0 : 1,
          }}
          scrolling="no"
          frameBorder="0"
        />
      </div>

      {renderError && (
        <div className="adm-alert error" style={{ marginTop: 10, marginBottom: 0 }}>
          {renderError}
        </div>
      )}

      {showExportActions && (
        <div className="adm-chart-save-bar">
          <button
            type="button"
            className="adm-btn adm-btn-primary"
            disabled={rendering || Boolean(exportingFormat)}
            onClick={() => handleExport('cmyk')}
          >
            {exportingFormat === 'cmyk' ? <Loader2 size={14} className="adm-spin" /> : <FileText size={14} />}
            <span>Lưu PDF Màu</span>
          </button>
          <button
            type="button"
            className="adm-btn"
            disabled={rendering || Boolean(exportingFormat)}
            onClick={() => handleExport('bw')}
          >
            {exportingFormat === 'bw' ? <Loader2 size={14} className="adm-spin" /> : <Printer size={14} />}
            <span>Lưu PDF Đen Trắng</span>
          </button>
          <button
            type="button"
            className="adm-btn"
            disabled={rendering || Boolean(exportingFormat)}
            onClick={() => handleExport('img4k')}
          >
            {exportingFormat === 'img4k' ? <Loader2 size={14} className="adm-spin" /> : <ImageIcon size={14} />}
            <span>Lưu Ảnh 4K</span>
          </button>
        </div>
      )}
    </div>
  );
}
