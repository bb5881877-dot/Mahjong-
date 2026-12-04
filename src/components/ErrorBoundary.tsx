import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Terjadi kesalahan saat merender tampilan.',
    };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[100dvh] bg-[#05190F] text-[#F7F1E1] flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl bg-[#1D100A] border border-[#C9972C]/50 p-6 text-center space-y-3">
            <h1 className="font-display text-lg font-bold text-[#FFE49E]">
              ADELLATOTO Mahjong
            </h1>
            <p className="text-xs text-[#E5DCC8] leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-[#E5B84B] text-[#1C0F0A] text-xs font-bold"
            >
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
