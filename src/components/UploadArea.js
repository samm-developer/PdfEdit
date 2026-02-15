import React, { useState, useRef } from 'react';
import { FiUploadCloud, FiFile } from 'react-icons/fi';
import './UploadArea.css';

const UploadArea = ({ onFileSelect }) => {
  const [isDragging, setIsDragging] = useState(false);
  const [fileName, setFileName] = useState('');
  const fileInputRef = useRef(null);

  const handleDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      processFile(files[0]);
    }
  };

  const handleFileInput = (e) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      processFile(files[0]);
    }
  };

  const processFile = (file) => {
    if (file.type !== 'application/pdf') {
      alert('Please upload a PDF file.');
      return;
    }
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (e) => {
      const arrayBuffer = e.target.result;
      onFileSelect(arrayBuffer, file.name);
    };
    reader.readAsArrayBuffer(file);
  };

  return (
    <div className="upload-page">
      <div className="upload-header">
        <div className="logo">
          <div className="logo-icon">
            <FiFile size={28} />
          </div>
          <h1>PDF Editor</h1>
        </div>
        <p className="subtitle">
          Upload your PDF and start editing directly in your browser.
          <br />
          Add text, draw, highlight, and more — then download your edited file.
        </p>
      </div>

      <div
        className={`upload-area ${isDragging ? 'dragging' : ''}`}
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,application/pdf"
          onChange={handleFileInput}
          className="file-input"
        />

        <div className="upload-content">
          <div className={`upload-icon ${isDragging ? 'bounce' : ''}`}>
            <FiUploadCloud size={48} />
          </div>
          <h2>{isDragging ? 'Drop your PDF here' : 'Drag & drop your PDF here'}</h2>
          <p>or click to browse files</p>
          <div className="upload-badge">PDF files supported</div>
        </div>

        {fileName && (
          <div className="file-name">
            <FiFile size={16} />
            <span>{fileName}</span>
          </div>
        )}
      </div>

      <div className="features">
        <div className="feature-card">
          <div className="feature-icon">&#9997;&#65039;</div>
          <h3>Add Text</h3>
          <p>Click anywhere to add and edit text on your PDF</p>
        </div>
        <div className="feature-card">
          <div className="feature-icon">&#9999;&#65039;</div>
          <h3>Draw & Annotate</h3>
          <p>Freehand drawing and shape tools for annotations</p>
        </div>
        <div className="feature-card">
          <div className="feature-icon">&#128396;&#65039;</div>
          <h3>Highlight</h3>
          <p>Highlight important sections with transparent overlays</p>
        </div>
        <div className="feature-card">
          <div className="feature-icon">&#128190;</div>
          <h3>Download</h3>
          <p>Export your edited PDF and save it instantly</p>
        </div>
      </div>
    </div>
  );
};

export default UploadArea;
