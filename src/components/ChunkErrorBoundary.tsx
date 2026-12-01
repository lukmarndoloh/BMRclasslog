import React from 'react';
import { RefreshCw, AlertTriangle } from 'lucide-react';

interface ChunkErrorBoundaryProps {
  children: React.ReactNode;
}

interface ChunkErrorBoundaryState {
  hasError: boolean;
}

export class ChunkErrorBoundary extends React.Component<
  ChunkErrorBoundaryProps,
  ChunkErrorBoundaryState
> {
  constructor(props: ChunkErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ChunkErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.warn('Lazy module load failed:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="bg-white rounded-2xl border border-amber-200 p-6 text-center space-y-3 my-6 max-w-md mx-auto shadow-sm">
          <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-slate-800">
              ไม่สามารถโหลดหน้าจอนี้ได้ชั่วคราว
            </h3>
            <p className="text-xs text-slate-500">
              อาจมีการอัปเดตระบบหรือเครือข่ายสะดุด กดรีเฟรชเพื่อโหลดข้อมูลล่าสุด (ข้อมูลที่บันทึกไว้ไม่หาย)
            </p>
          </div>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false })}
              className="px-3 py-2 text-xs font-semibold rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
            >
              ลองอีกครั้ง
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-bold rounded-xl bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>รีเฟรชหน้าเว็บ</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
