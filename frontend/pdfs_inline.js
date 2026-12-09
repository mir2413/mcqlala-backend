
        window.addEventListener('DOMContentLoaded', () => {
            loadNavLinks();
            loadPdfs();
        });

        async function loadPdfs() {
            try {
                const response = await fetch(`${API_BASE_URL}/pdfs?t=${Date.now()}`);
                const pdfs = await response.json();
                const container = document.getElementById('pdfsGrid');
                
                if (pdfs.length === 0) {
                    container.innerHTML = '<p style="text-align: center; color: #666; grid-column: 1/-1;">No study materials available yet.</p>';
                    return;
                }
                
                container.replaceChildren(...pdfs.filter(pdf => typeof pdf._id === 'string' && /^[a-f\d]{24}$/i.test(pdf._id)).map(pdf => {
                    const card = document.createElement('div');
                    card.className = 'pdf-card';
                    const fileIcon = document.createElement('i');
                    fileIcon.className = 'fa-solid fa-file-pdf pdf-icon';
                    const info = document.createElement('div');
                    info.className = 'pdf-info';
                    const name = document.createElement('h4');
                    name.textContent = pdf.name || 'Study material';
                    const date = document.createElement('p');
                    date.textContent = `Uploaded: ${new Date(pdf.uploadedAt).toLocaleDateString()}`;
                    const link = document.createElement('a');
                    link.href = '/api/pdfs/file/' + pdf._id;
                    link.target = '_blank';
                    link.rel = 'noopener noreferrer';
                    link.className = 'pdf-download';
                    const downloadIcon = document.createElement('i');
                    downloadIcon.className = 'fa-solid fa-download';
                    link.append(downloadIcon, ' Download');
                    info.append(name, date, link);
                    card.append(fileIcon, info);
                    return card;
                }));
            } catch (e) {
                document.getElementById('pdfsGrid').innerHTML = '<p style="text-align: center; color: red; grid-column: 1/-1;">Failed to load PDFs</p>';
            }
        }
    
