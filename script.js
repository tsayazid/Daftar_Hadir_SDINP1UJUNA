// Import modul Firebase yang diperlukan
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged, setPersistence, browserSessionPersistence } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, doc, setDoc, collection, query, where, onSnapshot, serverTimestamp, getDocs, getDoc } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

// Variabel Global dari Lingkungan Canvas (MANDATORY USE)
// Harap pastikan variabel-variabel ini tersedia di lingkungan eksekusi
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';
const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : {};
const initialAuthToken = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;

let db;
let auth;
let currentUserId = 'anonymous';

let canvas, ctx, isDrawing = false, lastX = 0, lastY = 0;

// --- FUNGSI UTILITY ---
function customAlert(message) {
    // Menggunakan fungsi alert browser bawaan sebagai pengganti modal kustom
    alert(message); 
    console.log("ALERT: " + message);
}

// Fungsi untuk mendapatkan path koleksi absensi harian (Public Data)
function getAttendanceCollectionPath() {
    // Menyimpan data di public agar semua pengguna dapat melihat daftar hadir hari ini.
    return `artifacts/${appId}/public/data/absensi_harian`;
}

// Fungsi untuk mendapatkan tanggal hari ini dalam format YYYY-MM-DD
function getTodayDateId() {
    const today = new Date();
    return today.toISOString().split('T')[0];
}

// Fungsi untuk mendapatkan tanggal hari ini dalam format IDN yang panjang
function formatCurrentDate() {
    const date = new Date();
    const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
    return date.toLocaleDateString('id-ID', options);
}

// Cek apakah canvas kosong
function isCanvasEmpty(ctx, canvas) {
    // Mendapatkan data piksel. Jika semua piksel putih, maka kosong.
    const pixelData = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 0; i < pixelData.length; i += 4) {
        // Mengecek apakah warna R, G, B tidak 255 (putih) atau jika ada transparansi
        if (pixelData[i] < 255 || pixelData[i + 1] < 255 || pixelData[i + 2] < 255) {
            return false; 
        }
    }
    return true; 
}


// --- INICIALISASI CANVAS TTD (FUNGSI UTAMA PERBAIKAN) ---

function setupSignaturePad() {
    canvas = document.getElementById('signatureCanvas');
    ctx = canvas.getContext('2d');

    // Mengatur resolusi internal canvas agar sesuai dengan ukuran tampilan
    function resizeCanvas() {
        const rect = canvas.getBoundingClientRect();
        // Menggunakan dimensi dari atribut HTML (350x150) sebagai default resolusi
        // atau bisa menggunakan rect.width / rect.height jika ingin resolusi dinamis
        canvas.width = 350; // Menggunakan nilai yang ada di HTML
        canvas.height = 150; // Menggunakan nilai yang ada di HTML
        
        // Atur ulang konfigurasi style dan latar belakang setelah resize
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 5; 
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    
    // Panggil resize pada saat setup awal
    resizeCanvas();
    
    // Fungsi untuk menggambar garis
    function draw(e) {
        if (!isDrawing) return;
        
        // Tentukan koordinat klien dari event (mouse atau sentuhan)
        const clientX = e.clientX || (e.touches && e.touches[0].clientX);
        const clientY = e.clientY || (e.touches && e.touches[0].clientY);

        if (clientX === undefined) return;

        // Mengubah koordinat layar menjadi koordinat kanvas relatif
        const rect = canvas.getBoundingClientRect();
        
        // Normalisasi koordinat agar sesuai dengan resolusi internal canvas (penting untuk CSS yang dinamis)
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        
        const currentX = (clientX - rect.left) * scaleX;
        const currentY = (clientY - rect.top) * scaleY;

        ctx.beginPath();
        ctx.moveTo(lastX, lastY);
        ctx.lineTo(currentX, currentY);
        ctx.stroke();

        lastX = currentX;
        lastY = currentY;
    }

    // Fungsi untuk memulai menggambar
    function startDrawing(e) {
        isDrawing = true;
        
        const clientX = e.clientX || (e.touches && e.touches[0].clientX);
        const clientY = e.clientY || (e.touches && e.touches[0].clientY);
        
        if (clientX === undefined) return;

        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;

        lastX = (clientX - rect.left) * scaleX;
        lastY = (clientY - rect.top) * scaleY;
        
        // Mulai menggambar segera setelah mouse/touch down
        draw(e); 
    }

    // Fungsi untuk menghentikan menggambar
    function stopDrawing() {
        if (isDrawing) {
            isDrawing = false;
            ctx.closePath(); 
        }
    }
    
    // Event Listener untuk Mouse
    canvas.addEventListener('mousedown', startDrawing);
    canvas.addEventListener('mousemove', draw);
    document.addEventListener('mouseup', stopDrawing); // Use document to handle mouse up outside canvas
    canvas.addEventListener('mouseout', () => {
        // Hanya hentikan jika mouse meninggalkan area saat menggambar (opsional)
        // Jika menggunakan document 'mouseup', ini mungkin tidak diperlukan
    }); 

    // Event Listener untuk Sentuhan (Touch) - FIX UTAMA UNTUK MOBILE
    canvas.addEventListener('touchstart', (e) => {
        e.preventDefault(); // Mencegah scrolling
        startDrawing(e);
    }, { passive: false });
    
    canvas.addEventListener('touchmove', (e) => {
        e.preventDefault(); // Mencegah scrolling saat menggambar
        draw(e);
    }, { passive: false });
    
    canvas.addEventListener('touchend', stopDrawing);

    // Tombol Hapus Tanda Tangan
    document.getElementById('clearSignatureBtn').addEventListener('click', () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        // Mengisi ulang dengan latar belakang putih
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    });

    // Menambahkan event listener ke tombol Check-in/Check-out
    document.getElementById('checkInBtn').addEventListener('click', () => {
        const employeeSelect = document.getElementById('employeeName');
        handleAttendance(ctx, canvas, employeeSelect);
    });
}

// --- FUNGSI UTAMA FIREBASE DAN LOGIKA UTAMA ---

async function initializeFirebase() {
    try {
        const app = initializeApp(firebaseConfig);
        db = getFirestore(app);
        auth = getAuth(app);
        
        await setPersistence(auth, browserSessionPersistence);

        if (initialAuthToken) {
            await signInWithCustomToken(auth, initialAuthToken);
        } else {
            await signInAnonymously(auth);
        }

        onAuthStateChanged(auth, (user) => {
            if (user) {
                currentUserId = user.uid;
                console.log("Firebase Auth Ready. User ID:", currentUserId);
                setupRealTimeAttendanceListener();
            } else {
                console.warn("User is signed out or anonymous.");
            }
        });
    } catch (error) {
        console.error("Error initializing Firebase:", error);
    }
}

// Mendengarkan perubahan data absensi harian secara real-time
function setupRealTimeAttendanceListener() {
    if (!db) return;
    const tableBody = document.getElementById('attendanceTable').querySelector('tbody');
    const todayId = getTodayDateId();

    // Query untuk mendapatkan semua absensi hari ini
    const q = query(collection(db, getAttendanceCollectionPath()), where("dateId", "==", todayId));

    onSnapshot(q, (snapshot) => {
        tableBody.innerHTML = ''; 
        let rowCount = 0;

        // Ambil semua data dan urutkan secara lokal
        const attendanceList = [];
        snapshot.forEach(docSnap => attendanceList.push(docSnap.data()));

        // Urutkan berdasarkan waktu check-in (dari yang paling awal)
        attendanceList.sort((a, b) => {
            const timeA = a.checkInTime || '99:99';
            const timeB = b.checkInTime || '99:99';
            return timeA.localeCompare(timeB);
        });

        attendanceList.forEach((data) => {
            rowCount++;
            
            const newRow = tableBody.insertRow();
            
            newRow.insertCell(0).textContent = rowCount;
            newRow.insertCell(1).textContent = data.employeeName;
            newRow.cells[1].classList.add('name-cell');
            
            newRow.insertCell(2).textContent = data.checkInTime || '-';
            newRow.insertCell(3).textContent = data.checkOutTime || '-'; 

            // Kolom Tanda Tangan
            const signatureCell = newRow.insertCell(4);
            signatureCell.classList.add('signature-cell');
            if (data.signatureDataUrl) {
                const img = document.createElement('img');
                // Menggunakan data URL yang disimpan (base64 image)
                img.src = data.signatureDataUrl; 
                img.alt = `Tanda Tangan ${data.employeeName}`;
                img.width = 150; 
                img.height = 50;
                signatureCell.appendChild(img);
            } else {
                signatureCell.textContent = '(Tidak Ada TTD)';
            }
        });

        console.log(`Tabel kehadiran harian diperbarui. Total ${rowCount} entri.`);
    }, (error) => {
        console.error("Error listening to attendance:", error);
    });
}

// Logika Check-In/Check-Out
async function handleAttendance(ctx, canvas, select) {
    if (!db) {
        customAlert("Sistem belum siap. Mohon tunggu otentikasi Firebase.");
        return;
    }

    const selectedOption = select.options[select.selectedIndex];
    if (selectedOption.value === "") {
        customAlert("Mohon pilih nama guru atau staf terlebih dahulu.");
        return;
    }

    const employeeId = selectedOption.value; 
    const employeeName = selectedOption.textContent.split('(')[0].trim(); // Ambil hanya nama, hapus jabatan
    const todayId = getTodayDateId();
    const docId = `${todayId}_${employeeId}`; 
    const docRef = doc(db, getAttendanceCollectionPath(), docId);
    
    // Waktu dalam format HH:MM
    const currentTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false });

    try {
        const docSnap = await getDoc(docRef);

        if (!docSnap.exists()) {
            // --- CHECK-IN ---
            if (isCanvasEmpty(ctx, canvas)) {
                customAlert("Gagal Check-in: Mohon berikan Tanda Tangan Digital Anda pada kotak di atas.");
                return;
            }

            // Batasi ukuran data URL untuk menghindari document size limit
            // Kompresi PNG dengan kualitas 50%
            const signatureDataUrl = canvas.toDataURL('image/png', 0.5); 

            await setDoc(docRef, {
                employeeId: employeeId,
                employeeName: employeeName,
                dateId: todayId,
                checkInTime: currentTime,
                checkOutTime: null,
                signatureDataUrl: signatureDataUrl,
                createdAt: serverTimestamp(),
                checkedInBy: currentUserId
            });

            customAlert(`Check-in berhasil untuk ${employeeName} pada jam ${currentTime}. Data tersimpan permanen.`);
            
        } else {
            // --- CHECK-OUT ---
            const data = docSnap.data();
            if (data.checkOutTime) {
                customAlert(`${employeeName} sudah Check-out hari ini pada jam ${data.checkOutTime}.`);
            } else {
                // UPDATE dokumen yang sudah ada (Check-out)
                await setDoc(docRef, {
                    checkOutTime: currentTime,
                    updatedAt: serverTimestamp()
                }, { merge: true }); 

                customAlert(`Check-out berhasil untuk ${employeeName} pada jam ${currentTime}. Selamat beristirahat.`);
            }
        }

        // Reset UI setelah sukses
        select.value = "";
        document.getElementById('clearSignatureBtn').click(); // Panggil fungsi clear
        
    } catch (error) {
        console.error("Error during attendance transaction:", error);
        customAlert("Terjadi kesalahan saat menyimpan data. Cek konsol untuk detail.");
    }
}


// --- FUNGSI REKAPITULASI LAPORAN DAN EKSPOR (CSV) ---

/**
 * Mengubah data laporan agregat (total hari hadir) menjadi format CSV dan memicu unduhan.
 * @param {Object} reportData Data rekapitulasi yang akan diekspor.
 */
function exportCSV(reportData) {
    if (Object.keys(reportData).length === 0) {
        customAlert("Tidak ada data untuk diekspor.");
        return;
    }

    // 1. Tentukan Header CSV
    let csvContent = "No.,Nama Karyawan,Total Hari Hadir\n";

    // 2. Isi Baris Data
    let rowNum = 1;
    for (const id in reportData) {
        const data = reportData[id];
        const nameSanitized = data.name.replace(/"/g, '""'); 
        
        csvContent += `${rowNum++},"${nameSanitized}",${data.totalAttendanceDays}\n`; 
    }

    // 3. Buat Blob dan Tautan Unduhan
    const today = new Date().toISOString().split('T')[0];
    const filename = `Rekap_Absensi_${today}.csv`;
    
    const BOM = "\uFEFF"; 
    const blob = new Blob([BOM + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", filename);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click(); 
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

async function generateOverallReport() {
    if (!db) {
        document.getElementById('reportContainer').innerHTML = '<div>Sistem belum siap. Mohon tunggu...</div>';
        return;
    }

    const reportContainer = document.getElementById('reportContainer');
    reportContainer.innerHTML = '<div class="text-center py-8 text-xl text-gray-600 font-semibold">Memuat laporan...</div>';

    try {
        const querySnapshot = await getDocs(collection(db, getAttendanceCollectionPath()));

        const aggregatedData = {}; 

        querySnapshot.forEach(docSnap => {
            const data = docSnap.data();
            const id = data.employeeId;

            if (!aggregatedData[id]) {
                aggregatedData[id] = { name: data.employeeName, totalAttendanceDays: 0 };
            }

            if (data.checkInTime) { 
                aggregatedData[id].totalAttendanceDays++;
            }
        });

        // 2. Buat Tampilan Laporan
        let html = `
            <div class="flex justify-between items-center mb-6 border-b pb-3">
                <h2 class="text-2xl font-bold text-gray-800">Rekapitulasi Kehadiran Pegawai</h2>
                <button id="exportCsvBtn" class="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded-lg shadow-md transition duration-150">
                    <svg class="w-5 h-5 inline mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path></svg>
                    Ekspor ke CSV
                </button>
            </div>
            
            <table class="min-w-full divide-y divide-gray-200">
                <thead class="bg-gray-50">
                    <tr>
                        <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">No.</th>
                        <th class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Nama Pegawai/Staf</th>
                        <th class="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Total Hari Hadir</th>
                    </tr>
                </thead>
                <tbody class="bg-white divide-y divide-gray-200">
        `;
        
        let rowNum = 1;
        const sortedReport = Object.values(aggregatedData).sort((a, b) => b.totalAttendanceDays - a.totalAttendanceDays);
        
        sortedReport.forEach(data => {
            html += `
                <tr>
                    <td class="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">${rowNum++}</td>
                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">${data.name}</td>
                    <td class="px-6 py-4 whitespace-nowrap text-center text-lg font-bold text-indigo-600">${data.totalAttendanceDays}</td>
                </tr>
            `;
        });

        html += `
                </tbody>
            </table>
        `;

        reportContainer.innerHTML = html;

        // 3. Tambahkan Event Listener Ekspor
        document.getElementById('exportCsvBtn').addEventListener('click', () => {
            exportCSV(aggregatedData);
        });

    } catch (error) {
        console.error("Error generating report:", error);
        reportContainer.innerHTML = `<div class="text-center py-8 text-red-500">Gagal memuat laporan: ${error.message}</div>`;
    }
}

// --- FUNGSI PENGONTROL TAMPILAN ---

function setupViewControls() {
    const attendanceSection = document.getElementById('attendanceSection');
    const reportSection = document.getElementById('reportSection');
    const showReportBtn = document.getElementById('showReportBtn');
    const hideReportBtn = document.getElementById('hideReportBtn');

    showReportBtn.addEventListener('click', () => {
        attendanceSection.classList.add('hidden');
        reportSection.classList.remove('hidden');
        showReportBtn.classList.add('hidden');
        hideReportBtn.classList.remove('hidden');
        
        generateOverallReport();
    });

    hideReportBtn.addEventListener('click', () => {
        reportSection.classList.add('hidden');
        attendanceSection.classList.remove('hidden');
        hideReportBtn.classList.add('hidden');
        showReportBtn.classList.remove('hidden');
    });
}


// --- INISIALISASI SAAT HALAMAN DIMUAT ---

window.onload = function() {
    // 1. Tampilkan Tanggal Hari Ini
    document.getElementById('currentDate').textContent = formatCurrentDate();
    
    // 2. Setup TTD Canvas dan Event Listener-nya (Area Perbaikan)
    setupSignaturePad();

    // 3. Setup Kontrol Tampilan (Report)
    setupViewControls();

    // 4. Inisialisasi Firebase 
    initializeFirebase();
};
