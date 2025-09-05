// frontend/src/App.js
import React, { useState, useRef, useEffect } from 'react';
import axios from 'axios';
import { MdDelete } from "react-icons/md";
import './App.css';

// Base URL for API calls. Change this for production.
const API_BASE_URL = 'https://amberflux-screen-back-1.onrender.com';

function App() {
  // State management
  const [recording, setRecording] = useState(false);
  const [recordedChunks, setRecordedChunks] = useState([]);
  const [recordingsList, setRecordingsList] = useState([]);
  const [timer, setTimer] = useState(0);
  const [maxTimeReached, setMaxTimeReached] = useState(false);
  const [deletingId, setDeletingId] = useState(null); // Track which recording is being deleted

  // Refs for accessing media streams and the recorder instance
  const mediaRecorderRef = useRef(null);
  const videoRef = useRef(null);
  const timerRef = useRef(null);

  // Fetch the list of recordings from the backend on component mount
  useEffect(() => {
    fetchRecordings();
  }, []);

  // Effect to handle the timer
  useEffect(() => {
    if (recording) {
      timerRef.current = setInterval(() => {
        setTimer((prevTimer) => {
          if (prevTimer >= 179) { // 3 minutes - 1 second (0-based)
            handleStopRecording();
            setMaxTimeReached(true);
            return 180;
          }
          return prevTimer + 1;
        });
      }, 1000);
    } else {
      clearInterval(timerRef.current);
    }

    // Cleanup interval on component unmount or when recording stops
    return () => clearInterval(timerRef.current);
  }, [recording]);

  // Format the timer for display (MM:SS)
  const formatTime = (timeInSeconds) => {
    const minutes = Math.floor(timeInSeconds / 60);
    const seconds = timeInSeconds % 60;
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  // Fetch all recordings from the backend API
  const fetchRecordings = async () => {
    try {
      const response = await axios.get(`${API_BASE_URL}/api/recordings`);
      setRecordingsList(response.data);
    } catch (error) {
      console.error("Error fetching recordings:", error);
      alert('Failed to fetch recordings list.');
    }
  };

  // Start the screen capture and recording process
  const startRecording = async () => {
    try {
      // Reset states
      setRecordedChunks([]);
      setTimer(0);
      setMaxTimeReached(false);

      // Request screen capture and microphone audio
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { mediaSource: "screen" },
        audio: true // Capture system audio (in supported browsers) or mic
      });

      // Optionally, add microphone audio
      const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const combinedStream = new MediaStream([
        ...stream.getVideoTracks(),
        ...audioStream.getAudioTracks()
      ]);

      // Display the live preview in the video element
      if (videoRef.current) {
        videoRef.current.srcObject = combinedStream;
      }

      // Create a new MediaRecorder instance
      const mediaRecorder = new MediaRecorder(combinedStream, {
        mimeType: 'video/webm;codecs=vp9,opus'
      });

      mediaRecorderRef.current = mediaRecorder;

      // Event handler for when data is available
      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          setRecordedChunks((prev) => [...prev, event.data]);
        }
      };

      mediaRecorder.onstop = () => {
        // Stop all tracks when recording is finished
        stream.getTracks().forEach(track => track.stop());
        audioStream.getTracks().forEach(track => track.stop());
        if (videoRef.current) {
          videoRef.current.srcObject = null; // Clear the preview
        }
      };

      // Start recording, capturing data every 1 second
      mediaRecorder.start(1000);
      setRecording(true);

    } catch (err) {
      console.error("Error starting recording:", err);
      alert('Could not start recording. Please ensure you grant the necessary permissions.');
    }
  };

  // Stop the recording process
  const handleStopRecording = () => {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      setRecording(false);
    }
  };

  // Download the recorded video
  const handleDownload = () => {
    if (recordedChunks.length === 0) {
      alert('No recording available to download.');
      return;
    }
    const blob = new Blob(recordedChunks, { type: 'video/webm' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `screen-recording-${Date.now()}.webm`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Upload the recorded video to the backend
  const handleUpload = async () => {
    if (recordedChunks.length === 0) {
      alert('No recording available to upload.');
      return;
    }

    const blob = new Blob(recordedChunks, { type: 'video/webm' });
    const formData = new FormData();
    // Append the blob with a filename. The 'file' key matches what Multer expects.
    formData.append('file', blob, `recording-${Date.now()}.webm`);

    try {
      await axios.post(`${API_BASE_URL}/api/recordings`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });
      alert('Recording uploaded successfully!');
      fetchRecordings(); // Refresh the list
      setRecordedChunks([]); // Clear the current recording
      setTimer(0);
    } catch (error) {
      console.error("Error uploading recording:", error);
      alert('Failed to upload recording.');
    }
  };

  // Delete a recording from the backend and update the list
  const handleDeleteRecording = async (recordingId) => {
    // Confirm before deleting
    if (!window.confirm('Are you sure you want to delete this recording? This action cannot be undone.')) {
      return;
    }

    setDeletingId(recordingId); // Start loading for this specific item
    try {
      await axios.delete(`${API_BASE_URL}/api/recordings/${recordingId}`);
      alert('Recording deleted successfully!');
      // Refresh the list to reflect the deletion
      fetchRecordings();
    } catch (error) {
      console.error("Error deleting recording:", error);
      alert('Failed to delete recording.');
    } finally {
      setDeletingId(null); // Stop loading regardless of success/error
    }
  };

  return (
    <div className="App min-h-screen bg-gray-100 p-8">
      <header className="App-header mb-8">
        <h1 className="text-3xl font-bold text-center text-gray-800">Screen Recorder</h1>
      </header>

      <main className="max-w-4xl mx-auto">
        {/* Preview and Controls Section */}
        <section className="bg-white p-6 rounded-lg shadow-md mb-8">
          <div className="flex justify-center mb-4">
            <video ref={videoRef} autoPlay muted className="w-full max-w-2xl h-auto border rounded" />
          </div>

          <div className="flex flex-col items-center space-y-4 sm:flex-row sm:space-y-0 sm:space-x-4 sm:justify-center">
            {/* Start/Stop Buttons */}
            {!recording ? (
              <button
                onClick={startRecording}
                className="px-6 py-2 bg-green-500 text-white font-semibold rounded hover:bg-green-600 disabled:bg-green-300 transition-colors"
                disabled={maxTimeReached}
              >
                Start Recording
              </button>
            ) : (
              <button
                onClick={handleStopRecording}
                className="px-6 py-2 bg-red-500 text-white font-semibold rounded hover:bg-red-600 transition-colors"
              >
                Stop Recording
              </button>
            )}

            {/* Timer Display */}
            <div className="text-xl font-mono font-semibold">
              {formatTime(timer)} / 03:00
            </div>

            {/* Download Button */}
            <button
              onClick={handleDownload}
              disabled={recordedChunks.length === 0}
              className="px-6 py-2 bg-blue-500 text-white font-semibold rounded hover:bg-blue-600 disabled:bg-blue-300 transition-colors"
            >
              Download
            </button>

            {/* Upload Button */}
            <button
              onClick={handleUpload}
              disabled={recordedChunks.length === 0}
              className="px-6 py-2 bg-purple-500 text-white font-semibold rounded hover:bg-purple-600 disabled:bg-purple-300 transition-colors"
            >
              Upload
            </button>
          </div>
        </section>

        {/* Recordings List Section */}
        <section className="bg-white p-6 rounded-lg shadow-md">
          <h2 className="text-2xl font-semibold mb-4 text-gray-800">Previous Recordings</h2>
          {recordingsList.length === 0 ? (
            <p className="text-gray-500">No recordings found. Upload one above!</p>
          ) : (
            <ul className="divide-y divide-gray-200">
              {recordingsList.map(rec => (
                <li key={rec.id} className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between">
                  <div className="mb-2 sm:mb-0 flex-1">
                    <p className="font-medium">{rec.original_name}</p>
                    <p className="text-sm text-gray-500">
                      {new Date(rec.created_at).toLocaleString()} • {Math.round(rec.file_size / 1024)} KB
                    </p>
                  </div>
                  
                  <div className="flex items-center space-x-4 mt-2 sm:mt-0">
                    {/* Video Player */}
                    <video controls style={{ width: '300px', height: 'auto' }} className="flex-shrink-0">
                      <source src={`${API_BASE_URL}/api/recordings/${rec.id}`} type="video/webm" />
                      Your browser does not support the video tag.
                    </video>
                    
                    {/* Delete Button with React Icon */}
                    <button
                      onClick={() => handleDeleteRecording(rec.id)}
                      disabled={deletingId === rec.id}
                      className="px-4 py-2 bg-red-500 text-white font-semibold rounded hover:bg-red-600 disabled:bg-red-300 transition-colors flex items-center justify-center"
                      title="Delete this recording"
                      aria-label="Delete recording"
                    >
                    {deletingId === rec.id ? (
                    // Loading spinner
                    <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                  ) : (
                  // React Icons delete component
                  <MdDelete className="h-5 w-5" />
                  )}
                </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
        
      </main>
    </div>
  );
}

export default App;