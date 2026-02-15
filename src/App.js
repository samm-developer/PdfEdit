import React, { useState } from 'react';
import UploadArea from './components/UploadArea';
import PdfEditor from './components/PdfEditor';
import './App.css';

function App() {
  const [pdfData, setPdfData] = useState(null);
  const [fileName, setFileName] = useState('');

  const handleFileSelect = (arrayBuffer, name) => {
    setPdfData(arrayBuffer);
    setFileName(name);
  };

  const handleBack = () => {
    setPdfData(null);
    setFileName('');
  };

  return (
    <div className="App">
      {pdfData ? (
        <PdfEditor pdfData={pdfData} fileName={fileName} onBack={handleBack} />
      ) : (
        <UploadArea onFileSelect={handleFileSelect} />
      )}
    </div>
  );
}

export default App;
