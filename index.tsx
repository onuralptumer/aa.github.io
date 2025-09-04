import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createRoot } from 'react-dom/client';

// --- TYPE DEFINITIONS ---
interface InvestmentItem {
  id: string;
  amount: number;
  currency: 'TRY' | 'USD' | 'EUR';
  categoryId: string;
}

interface Category {
  id: string;
  name: string;
  isInstantCash: boolean;
}

interface HistoryRecord {
  id: string;
  timestamp: string;
  totalUSD: number;
  totalTL: number;
  instantCashUSD: number;
  usdTryRate: number;
}

interface Rates {
  TRY: number; // 1 USD to TRY
  EUR: number; // 1 USD to EUR
  date: string;
}

type ActiveTab = 'dashboard' | 'categories' | 'investments' | 'history';

// --- UTILITY FUNCTIONS ---
const formatCurrency = (value: number, currency: 'USD' | 'TRY') => {
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(value);
}


// --- PIE CHART COMPONENT ---
const PieChart = ({ data, colors }: { data: { name: string; value: number }[], colors: string[] }) => {
    const total = useMemo(() => data.reduce((sum, item) => sum + item.value, 0), [data]);
    if (total === 0) {
        return <div className="status-message">No investment data to display.</div>;
    }

    let cumulativePercent = 0;

    const getCoordinatesForPercent = (percent: number) => {
        const x = Math.cos(2 * Math.PI * percent);
        const y = Math.sin(2 * Math.PI * percent);
        return [x, y];
    };

    const slices = data.map((item, index) => {
        const percent = item.value / total;
        const [startX, startY] = getCoordinatesForPercent(cumulativePercent);
        cumulativePercent += percent;
        const [endX, endY] = getCoordinatesForPercent(cumulativePercent);
        const largeArcFlag = percent > 0.5 ? 1 : 0;

        const pathData = [
            `M ${startX} ${startY}`, // Move
            `A 1 1 0 ${largeArcFlag} 1 ${endX} ${endY}`, // Arc
            `L 0 0`, // Line to center
        ].join(' ');

        return <path key={item.name} d={pathData} fill={colors[index % colors.length]} />;
    });

    return (
        <div className="pie-chart-container">
            <svg viewBox="-1.2 -1.2 2.4 2.4" style={{ width: '200px', height: '200px', transform: 'rotate(-90deg)' }}>
                {slices}
            </svg>
            <ul className="pie-chart-legend">
                {data.map((item, index) => (
                    <li key={item.name}>
                        <span className="legend-color-box" style={{ backgroundColor: colors[index % colors.length] }}></span>
                        {item.name} ({((item.value / total) * 100).toFixed(1)}%)
                    </li>
                ))}
            </ul>
        </div>
    );
};


// --- LINE CHART COMPONENT ---
const LineChart = ({ data }: { data: HistoryRecord[] }) => {
    if (data.length < 2) {
        return <div className="status-message">Need at least two history records to display a chart.</div>;
    }

    const width = 500;
    const height = 160;
    const margin = { top: 20, right: 20, bottom: 40, left: 60 };
    const innerWidth = width - margin.left - margin.right;
    const innerHeight = height - margin.top - margin.bottom;
    
    const formatAxisValue = useCallback((value: number) => {
        if (Math.abs(value) >= 1_000_000) {
            return `${(value / 1_000_000).toFixed(1)}M`;
        }
        if (Math.abs(value) >= 1_000) {
            return `${(value / 1_000).toFixed(1)}K`;
        }
        return value.toFixed(0);
    }, []);

    const formatAxisDate = useCallback((date: Date) => {
        return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    }, []);

    const parsedData = useMemo(() => data.map(d => ({
        date: new Date(d.timestamp),
        value: d.totalUSD
    })).sort((a, b) => a.date.getTime() - b.date.getTime()), [data]);


    const { xScale, yScale, yAxisLabels } = useMemo(() => {
        const dates = parsedData.map(d => d.date.getTime());
        const minDate = Math.min(...dates);
        const maxDate = Math.max(...dates);
        
        const xScaleFn = (date: Date) => {
            if (maxDate === minDate) return innerWidth / 2;
            return ((date.getTime() - minDate) / (maxDate - minDate)) * innerWidth;
        };

        const values = parsedData.map(d => d.value);
        const minValue = Math.min(...values);
        const maxValue = Math.max(...values);
        
        const yMin = minValue > 0 ? minValue * 0.95 : minValue * 1.05;
        const yMax = maxValue > 0 ? maxValue * 1.05 : maxValue * 0.95;

        const yScaleFn = (value: number) => {
            if (yMax === yMin) return innerHeight / 2;
            return innerHeight - ((value - yMin) / (yMax - yMin)) * innerHeight;
        };
        
        const labels = new Map<string, { value: string, y: number }>();
        const numLabels = 5;
        if (yMax === yMin) {
            const formattedValue = formatAxisValue(minValue);
            labels.set(formattedValue, { value: formattedValue, y: yScaleFn(minValue) });
        } else {
             for (let i = 0; i < numLabels; i++) {
                const value = yMin + (yMax - yMin) * (i / (numLabels - 1));
                const formattedValue = formatAxisValue(value);
                if (!labels.has(formattedValue)) {
                    labels.set(formattedValue, {
                        value: formattedValue,
                        y: yScaleFn(value)
                    });
                }
            }
        }
       
        return { xScale: xScaleFn, yScale: yScaleFn, yAxisLabels: Array.from(labels.values()) };
    }, [parsedData, innerWidth, innerHeight, formatAxisValue]);
    
    const linePath = useMemo(() => {
        return "M" + parsedData
            .map(d => `${xScale(d.date)},${yScale(d.value)}`)
            .join(" L");
    }, [parsedData, xScale, yScale]);
    
    const xAxisLabels = useMemo(() => {
        if (parsedData.length < 2) return [];
        const uniqueDates = [...new Map(parsedData.map(d => [d.date.toLocaleDateString(), d.date])).values()];
        if (uniqueDates.length < 2) return [{ value: formatAxisDate(uniqueDates[0]), x: xScale(uniqueDates[0]) }];

        const first = uniqueDates[0];
        const last = uniqueDates[uniqueDates.length - 1];
        const labels = [{ value: formatAxisDate(first), x: xScale(first) }];

        if (uniqueDates.length > 2) {
             const middleIndex = Math.floor(uniqueDates.length / 2);
             const middle = uniqueDates[middleIndex];
             labels.push({ value: formatAxisDate(middle), x: xScale(middle) });
        }
        
        labels.push({ value: formatAxisDate(last), x: xScale(last) });
        return labels;

    }, [parsedData, xScale, formatAxisDate]);


    return (
        <div className="line-chart-container">
            <h3 className="chart-title">Total Investment (USD) Over Time</h3>
            <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet" className="line-chart-svg">
                <g transform={`translate(${margin.left},${margin.top})`}>
                    {yAxisLabels.map(({ y }, i) => (
                        <line key={i} className="grid-line" x1="0" y1={y} x2={innerWidth} y2={y} />
                    ))}
                    <line className="axis-line" x1="0" y1={0} x2="0" y2={innerHeight} />
                    <line className="axis-line" x1="0" y1={innerHeight} x2={innerWidth} y2={innerHeight} />

                    {yAxisLabels.map(({ value, y }, i) => (
                        <text key={i} className="axis-text" x={-10} y={y} dy="0.32em" textAnchor="end">
                            ${value}
                        </text>
                    ))}
                    
                    {xAxisLabels.map(({ value, x }, i) => {
                        let anchor: 'start' | 'middle' | 'end' = 'middle';
                        if (xAxisLabels.length > 1) {
                            if (i === 0) anchor = 'start';
                            else if (i === xAxisLabels.length - 1) anchor = 'end';
                        }
                        return (
                            <text key={i} className="axis-text" x={x} y={innerHeight + 20} textAnchor={anchor}>
                                {value}
                            </text>
                        );
                    })}

                    <path className="line-path" d={linePath} />
                    
                    {parsedData.map((d, i) => (
                        <circle
                            key={i}
                            className="data-point"
                            cx={xScale(d.date)}
                            cy={yScale(d.value)}
                            r="4"
                        >
                           <title>
                                {d.date.toLocaleDateString()}: {formatCurrency(d.value, 'USD')}
                           </title>
                        </circle>
                    ))}
                </g>
            </svg>
        </div>
    );
};


// --- MAIN APP COMPONENT ---
const App = () => {
  // --- STATE MANAGEMENT ---
  const [categories, setCategories] = useState<Category[]>(() => {
    try {
      const saved = localStorage.getItem('investment_categories');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [items, setItems] = useState<InvestmentItem[]>(() => {
    try {
      const saved = localStorage.getItem('investment_items');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  
  const [history, setHistory] = useState<HistoryRecord[]>(() => {
    try {
        const saved = localStorage.getItem('investment_history');
        return saved ? JSON.parse(saved) : [];
    } catch {
        return [];
    }
  });

  const [rates, setRates] = useState<Rates | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const importFileRef = useRef<HTMLInputElement>(null);
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [editFormData, setEditFormData] = useState<HistoryRecord | null>(null);


  // --- DATA PERSISTENCE & FETCHING ---
  useEffect(() => {
    localStorage.setItem('investment_categories', JSON.stringify(categories));
  }, [categories]);

  useEffect(() => {
    localStorage.setItem('investment_items', JSON.stringify(items));
  }, [items]);
  
  useEffect(() => {
    localStorage.setItem('investment_history', JSON.stringify(history));
  }, [history]);

  useEffect(() => {
    const fetchRates = async () => {
      try {
        const response = await fetch('https://api.frankfurter.app/latest?from=USD&to=TRY,EUR');
        if (!response.ok) throw new Error('Failed to fetch currency rates.');
        const data = await response.json();
        setRates({ TRY: data.rates.TRY, EUR: data.rates.EUR, date: data.date });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'An unknown error occurred.');
      }
    };
    fetchRates();
  }, []);
  
  // --- HELPER & UTILITY FUNCTIONS ---
  const convertToUSD = useCallback((amount: number, currency: InvestmentItem['currency']): number => {
    if (!rates) return 0;
    switch (currency) {
      case 'USD': return amount;
      case 'TRY': return amount / rates.TRY;
      case 'EUR': return amount / rates.EUR;
      default: return 0;
    }
  }, [rates]);

  // --- CALCULATIONS ---
  const totals = useMemo(() => {
    const categoryTotals: { [key: string]: { totalUSD: number; isInstantCash: boolean } } = {};
    categories.forEach(c => {
      categoryTotals[c.id] = { totalUSD: 0, isInstantCash: c.isInstantCash };
    });

    items.forEach(item => {
      if (categoryTotals[item.categoryId]) {
        categoryTotals[item.categoryId].totalUSD += convertToUSD(item.amount, item.currency);
      }
    });

    let totalUSD = 0;
    let instantCashUSD = 0;
    Object.values(categoryTotals).forEach(ct => {
      totalUSD += ct.totalUSD;
      if (ct.isInstantCash) {
        instantCashUSD += ct.totalUSD;
      }
    });
    
    const totalTL = totalUSD * (rates?.TRY || 0);

    return { categoryTotals, totalUSD, instantCashUSD, totalTL };
  }, [items, categories, rates, convertToUSD]);

  const pieChartData = useMemo(() => {
    return categories
      .map(c => ({
        name: c.name,
        value: totals.categoryTotals[c.id]?.totalUSD || 0
      }))
      .filter(d => d.value > 0);
  }, [categories, totals.categoryTotals]);

  // --- EVENT HANDLERS ---
  const addCategory = (name: string, isInstantCash: boolean) => {
    if (name && !categories.some(c => c.name.toLowerCase() === name.toLowerCase())) {
      setCategories([...categories, { id: Date.now().toString(), name, isInstantCash }]);
    }
  };

  const removeCategory = (id: string) => {
    setCategories(categories.filter(c => c.id !== id));
    setItems(items.filter(item => item.categoryId !== id));
  };
  
  const addItem = (amount: number, currency: InvestmentItem['currency'], categoryId: string) => {
    if (amount > 0 && categoryId) {
      setItems([...items, { id: Date.now().toString(), amount, currency, categoryId }]);
    }
  };

  const removeItem = (id: string) => {
    setItems(items.filter(item => item.id !== id));
  };
  
  const addHistoryRecord = () => {
    const newRecord: HistoryRecord = {
      id: Date.now().toString(),
      timestamp: new Date().toISOString(),
      totalUSD: totals.totalUSD,
      totalTL: totals.totalTL,
      instantCashUSD: totals.instantCashUSD,
      usdTryRate: rates?.TRY || 0,
    };
    setHistory([newRecord, ...history]); // Prepend to show newest first
  };

  const removeHistoryRecord = (id: string) => {
    setHistory(history.filter(record => record.id !== id));
  };

  const handleEditRecord = (record: HistoryRecord) => {
    setEditingRecordId(record.id);
    const date = new Date(record.timestamp);
    const timezoneOffset = date.getTimezoneOffset() * 60000;
    const localISOTime = new Date(date.getTime() - timezoneOffset).toISOString().slice(0, 16);
    setEditFormData({ ...record, timestamp: localISOTime });
  };

  const handleCancelEdit = () => {
    setEditingRecordId(null);
    setEditFormData(null);
  };

  const handleEditFormChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!editFormData) return;
    const { name, value, type } = e.target;
    setEditFormData({
        ...editFormData,
        [name]: type === 'number' ? parseFloat(value) || 0 : value,
    });
  };

  const handleSaveRecord = () => {
    if (!editFormData) return;
    setHistory(history.map(record => {
        if (record.id === editingRecordId) {
            return { ...editFormData, timestamp: new Date(editFormData.timestamp).toISOString() };
        }
        return record;
    }));
    handleCancelEdit();
  };

  
  const handleExport = () => {
      const dataStr = JSON.stringify({ categories, items, history }, null, 2);
      const dataBlob = new Blob([dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(dataBlob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `investment-tracker-backup-${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
  };
  
  const handleImport = (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (e) => {
          try {
              const text = e.target?.result;
              if (typeof text !== 'string') throw new Error("Invalid file content");
              const data = JSON.parse(text);
              if (Array.isArray(data.categories) && Array.isArray(data.items)) {
                  setCategories(data.categories);
                  setItems(data.items);
                  if(Array.isArray(data.history)) {
                    setHistory(data.history);
                  } else {
                    setHistory([]); // Reset if not present in backup
                  }
              } else {
                  alert('Invalid JSON structure.');
              }
          } catch (err) {
              alert('Failed to parse JSON file.');
          }
      };
      reader.readAsText(file);
      event.target.value = ''; // Reset input
  };
  
  // --- FORM SUBMISSION HANDLERS ---
  const handleAddCategorySubmit = (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const formData = new FormData(e.currentTarget);
      const name = formData.get('categoryName') as string;
      const isInstantCash = formData.get('isInstantCash') === 'on';
      addCategory(name.trim(), isInstantCash);
      e.currentTarget.reset();
  }

  const handleAddItemSubmit = (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const formData = new FormData(e.currentTarget);
      const amount = parseFloat(formData.get('amount') as string);
      const currency = formData.get('currency') as InvestmentItem['currency'];
      const categoryId = formData.get('categoryId') as string;
      addItem(amount, currency, categoryId);
      e.currentTarget.reset();
  }

  // --- RENDER ---
  if (error) return <div className="status-message">{error}</div>;
  if (!rates) return <div className="status-message">Loading currency rates...</div>;

  return (
    <div className="app-container">
      <header className="header">
        <h1>Investment Tracker</h1>
        <div className="header-actions">
          <input type="file" accept=".json" ref={importFileRef} onChange={handleImport} style={{ display: 'none' }} />
          <button className="btn-secondary" onClick={() => importFileRef.current?.click()}>Import</button>
          <button className="btn-secondary" onClick={handleExport}>Export</button>
        </div>
      </header>

      <nav className="tabs">
        <button className={activeTab === 'dashboard' ? 'active' : ''} onClick={() => setActiveTab('dashboard')}>Dashboard</button>
        <button className={activeTab === 'categories' ? 'active' : ''} onClick={() => setActiveTab('categories')}>Categories</button>
        <button className={activeTab === 'investments' ? 'active' : ''} onClick={() => setActiveTab('investments')}>Investments</button>
        <button className={activeTab === 'history' ? 'active' : ''} onClick={() => setActiveTab('history')}>History</button>
      </nav>

      <main>
        {activeTab === 'dashboard' && (
          <section className="dashboard" aria-labelledby="dashboard-heading">
            <div className="card">
              <h2 id="dashboard-heading">Dashboard</h2>
              <div className="dashboard-grid">
                <div className="metric-card">
                  <h3>Total (USD)</h3>
                  <p>{formatCurrency(totals.totalUSD, 'USD')}</p>
                </div>
                <div className="metric-card">
                  <h3>Total (TL)</h3>
                  <p>{formatCurrency(totals.totalTL, 'TRY')}</p>
                </div>
                <div className="metric-card">
                  <h3>Instant Cash (USD)</h3>
                  <p>{formatCurrency(totals.instantCashUSD, 'USD')}</p>
                </div>
                <div className="metric-card">
                  <h3>USD/TRY Rate</h3>
                  <p>{rates.TRY.toFixed(4)}</p>
                  {rates.date && <small className="rate-time">Rates from {rates.date}</small>}
                </div>
              </div>
               <div className="dashboard-actions">
                 <button className="btn-primary" onClick={addHistoryRecord}>Record Snapshot</button>
               </div>
              <PieChart data={pieChartData} colors={['#a2d2ff', '#bde0fe', '#ffafcc', '#fcf6bd', '#d0f4de']} />
            </div>
          </section>
        )}

        {activeTab === 'categories' && (
          <section aria-labelledby="category-heading">
            <div className="card">
                <h2 id="category-heading">Manage Categories</h2>
                <form onSubmit={handleAddCategorySubmit}>
                    <div className="form-grid">
                        <div className="form-group" style={{gridColumn: '1 / -1'}}>
                            <label htmlFor="categoryName">Category Name</label>
                            <input type="text" id="categoryName" name="categoryName" required />
                        </div>
                        <div className="checkbox-group">
                            <input type="checkbox" id="isInstantCash" name="isInstantCash" />
                            <label htmlFor="isInstantCash">Mark as Instant Cash</label>
                        </div>
                        <button type="submit" className="btn-primary">Add Category</button>
                    </div>
                </form>
                <div className="list-container">
                    {categories.map(c => (
                        <div key={c.id} className="list-item">
                            <div className="item-details">
                                <span className="item-name">{c.name}</span>
                                {c.isInstantCash && <span className="cash-badge">INSTANT CASH</span>}
                            </div>
                            <button className="btn-danger" onClick={() => removeCategory(c.id)} aria-label={`Remove ${c.name} category`}>&times;</button>
                        </div>
                    ))}
                </div>
            </div>
          </section>
        )}

        {activeTab === 'investments' && (
          <section aria-labelledby="investment-heading">
            <div className="card">
                <h2 id="investment-heading">Manage Investments</h2>
                {categories.length > 0 ? (
                    <form onSubmit={handleAddItemSubmit}>
                        <div className="form-grid">
                            <div className="form-group">
                                <label htmlFor="amount">Amount</label>
                                <input type="number" id="amount" name="amount" step="0.01" required />
                            </div>
                            <div className="form-group">
                                <label htmlFor="currency">Currency</label>
                                <select id="currency" name="currency" defaultValue="TRY">
                                    <option value="TRY">TL</option>
                                    <option value="USD">USD</option>
                                    <option value="EUR">EUR</option>
                                </select>
                            </div>
                            <div className="form-group">
                                <label htmlFor="categoryId">Category</label>
                                <select id="categoryId" name="categoryId" required>
                                    <option value="">Select...</option>
                                    {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                                </select>
                            </div>
                            <button type="submit" className="btn-primary">Add Item</button>
                        </div>
                    </form>
                ) : <p className="status-message">Please add a category first.</p>}
                 <div className="list-container">
                    {categories.map(c => (
                        <div key={c.id}>
                            {items.filter(i => i.categoryId === c.id).length > 0 &&
                                <h3 className="category-header">{c.name}</h3>
                            }
                            {items.filter(i => i.categoryId === c.id).map(item => (
                                <div key={item.id} className="list-item">
                                    <div className="item-details">
                                        <span className="item-name">{item.amount.toLocaleString()} {item.currency}</span>
                                    </div>
                                    <button className="btn-danger" onClick={() => removeItem(item.id)} aria-label={`Remove investment of ${item.amount} ${item.currency}`}>&times;</button>
                                </div>
                            ))}
                        </div>
                    ))}
                </div>
            </div>
          </section>
        )}
        
        {activeTab === 'history' && (
            <section aria-labelledby="history-heading">
                <div className="card">
                    <h2 id="history-heading">History</h2>
                    {history.length > 0 ? (
                        <>
                            <LineChart data={history} />
                            <div className="list-container">
                                {history.map(record => (
                                  editingRecordId === record.id && editFormData ? (
                                    <div key={record.id} className="history-item">
                                        <div className="history-item-body">
                                            <div className="form-group">
                                                <label>Date</label>
                                                <input type="datetime-local" name="timestamp" value={editFormData.timestamp} onChange={handleEditFormChange} />
                                            </div>
                                            <div className="form-group">
                                                <label>Total (USD)</label>
                                                <input type="number" name="totalUSD" value={editFormData.totalUSD} onChange={handleEditFormChange} step="0.01" />
                                            </div>
                                            <div className="form-group">
                                                <label>Total (TL)</label>
                                                <input type="number" name="totalTL" value={editFormData.totalTL} onChange={handleEditFormChange} step="0.01" />
                                            </div>
                                            <div className="form-group">
                                                <label>Instant Cash (USD)</label>
                                                <input type="number" name="instantCashUSD" value={editFormData.instantCashUSD} onChange={handleEditFormChange} step="0.01" />
                                            </div>
                                            <div className="form-group">
                                                <label>USD/TRY Rate</label>
                                                <input type="number" name="usdTryRate" value={editFormData.usdTryRate} onChange={handleEditFormChange} step="0.0001" />
                                            </div>
                                        </div>
                                        <div className="edit-actions">
                                            <button onClick={handleCancelEdit} className="btn-secondary">Cancel</button>
                                            <button onClick={handleSaveRecord} className="btn-primary">Save</button>
                                        </div>
                                    </div>
                                  ) : (
                                    <div key={record.id} className="history-item">
                                        <div className="history-item-header">
                                            <h3>{new Date(record.timestamp).toLocaleString()}</h3>
                                            <div className="history-item-actions">
                                                <button className="btn-edit" onClick={() => handleEditRecord(record)} aria-label={`Edit history record from ${new Date(record.timestamp).toLocaleString()}`}>
                                                    Edit
                                                </button>
                                                <button className="btn-danger" onClick={() => removeHistoryRecord(record.id)} aria-label={`Remove history record from ${new Date(record.timestamp).toLocaleString()}`}>&times;</button>
                                            </div>
                                        </div>
                                        <div className="history-item-body">
                                            <div className="history-metric">
                                                <h4>Total (USD)</h4>
                                                <p>{formatCurrency(record.totalUSD, 'USD')}</p>
                                            </div>
                                            <div className="history-metric">
                                                <h4>Total (TL)</h4>
                                                <p>{formatCurrency(record.totalTL, 'TRY')}</p>
                                            </div>
                                            <div className="history-metric">
                                                <h4>Instant Cash (USD)</h4>
                                                <p>{formatCurrency(record.instantCashUSD, 'USD')}</p>
                                            </div>
                                            <div className="history-metric">
                                                <h4>USD/TRY Rate</h4>
                                                <p>{record.usdTryRate.toFixed(4)}</p>
                                            </div>
                                        </div>
                                    </div>
                                  )
                                ))}
                            </div>
                        </>
                    ) : (
                        <p className="status-message">No history records yet. Go to the dashboard to record a snapshot.</p>
                    )}
                </div>
            </section>
        )}
      </main>
    </div>
  );
};

const container = document.getElementById('root');
const root = createRoot(container!);
root.render(<App />);