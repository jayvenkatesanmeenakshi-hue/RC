import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Delete, Hash } from 'lucide-react';

interface CalculatorProps {
  onUnlock: () => void;
  setupMode: boolean;
  onPinSet: () => void;
}

export const Calculator: React.FC<CalculatorProps> = ({ onUnlock, setupMode, onPinSet }) => {
  const [display, setDisplay] = useState('');
  const [equation, setEquation] = useState('');
  const [isNewValue, setIsNewValue] = useState(true);

  const [setupStep, setSetupStep] = useState<'INITIAL' | 'CONFIRM' | null>(setupMode ? 'INITIAL' : null);
  const [tempPin, setTempPin] = useState('');

  const handleDigit = (digit: string) => {
    if (isNewValue) {
      setDisplay(digit);
      setIsNewValue(false);
    } else {
      // Only limit to 10 digits
      if (display.length < 10) {
        setDisplay(display + digit);
      }
    }
  };
// ... rest of logic

  const handleOperator = (op: string) => {
    setEquation((display || '0') + ' ' + op + ' ');
    setIsNewValue(true);
  };

  const handleClear = () => {
    setDisplay('');
    setEquation('');
    setIsNewValue(true);
  };

  const calculate = () => {
    const currentPin = localStorage.getItem('calc_pin');

    if (setupStep === 'INITIAL') {
      if (display.length === 4) {
        setTempPin(display);
        setSetupStep('CONFIRM');
        setDisplay('');
        setIsNewValue(true);
      }
      return;
    }

    if (setupStep === 'CONFIRM') {
      if (display === tempPin) {
        localStorage.setItem('calc_pin', display);
        setSetupStep(null);
        onPinSet();
        setDisplay('');
        setIsNewValue(true);
      } else {
        setSetupStep('INITIAL');
        setDisplay('');
        setIsNewValue(true);
      }
      return;
    }

    // Check for secret PIN first
    if (display === currentPin && currentPin) {
      onUnlock();
      return;
    }

    try {
      const fullEquation = equation + (display || '0');
      // Using Function constructor as a safer alternative to eval for simple math if needed
      // But for a simple calculator, we can do basic parsing
      const result = eval(fullEquation.replace('×', '*').replace('÷', '/'));
      setDisplay(String(Number(result.toFixed(8))));
      setEquation('');
      setIsNewValue(true);
    } catch (e) {
      setDisplay('Error');
      setIsNewValue(true);
    }
  };

  const buttons = [
    ['C', '±', '%', '÷'],
    ['7', '8', '9', '×'],
    ['4', '5', '6', '-'],
    ['1', '2', '3', '+'],
    ['0', '.', '=']
  ];

  return (
    <div className="flex flex-col h-screen bg-[#0f172a] text-white p-4 font-sans select-none overflow-hidden relative">
      {/* Phone status bar simulation */}
      <div className="h-6 w-full flex justify-center items-center gap-2 mb-8">
        <div className="w-12 h-1 bg-slate-800 rounded-full"></div>
      </div>

      <div className="flex-1 flex flex-col justify-end pb-8 px-2">
        <div className="text-right text-slate-500 text-sm h-6 overflow-hidden mb-2">
          {equation}
        </div>
        <div className="text-right text-7xl font-light tracking-tighter truncate text-slate-100">
          {display}
        </div>
      </div>

      <div className="grid grid-cols-4 gap-4 pb-12">
        {buttons.flat().map((btn) => (
          <motion.button
            key={btn}
            whileTap={{ scale: 0.92 }}
            onClick={() => {
              if (btn === 'C') handleClear();
              else if (btn === '±') {
                setDisplay(display.startsWith('-') ? display.slice(1) : '-' + display);
              }
              else if (['+', '-', '×', '÷'].includes(btn)) handleOperator(btn);
              else if (btn === '=') calculate();
              else if (btn === '.') {
                if (!display.includes('.')) setDisplay(display + '.');
              }
              else if (btn === '%') {
                setDisplay(String(parseFloat(display) / 100));
              }
              else handleDigit(btn);
            }}
            className={`
              h-16 rounded-full flex items-center justify-center text-xl font-medium transition-colors
              ${btn === '=' ? 'bg-emerald-500 text-white' : 
                ['C', '±', '%'].includes(btn) ? 'bg-slate-800 text-sky-400' :
                ['÷', '×', '-', '+'].includes(btn) ? 'bg-sky-600 text-white' :
                btn === '0' ? 'bg-slate-700 text-white col-span-2' : 
                'bg-slate-700 text-white'}
              shadow-lg
            `}
          >
            {btn}
          </motion.button>
        ))}
      </div>
      
      <div className="absolute bottom-2 left-1/2 -translate-x-1/2 w-24 h-1 bg-white/20 rounded-full"></div>

      <div className="text-center pb-4 min-h-[40px]">
      </div>
    </div>
  );
};
