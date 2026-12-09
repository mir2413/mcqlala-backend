
        // Ensure API_BASE_URL is defined
        if (typeof API_BASE_URL === 'undefined') {
            window.API_BASE_URL = window.location.origin + '/api';
        }
        
        // Fetch override handled by app.js (credentials + CSRF tokens)

        // SECURITY: Escape HTML to prevent XSS
        function escapeHtml(text) {
            if (typeof text !== 'string') return text;
            return text
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/"/g, "&quot;")
                .replace(/'/g, "&#039;");
        }

        let allMCQs = [];
        let currentMCQPage = 1;
        let siteStructure = {};
        let subjectIdMap = {};
        let editingId = null;
        let editingSubjectId = null;
        let activeGuide = null;
        let guideRequest = 0;
        let currentUserPage = 1;

        window.addEventListener('DOMContentLoaded', async () => {
            // Pre-flight check: Ensure app.js loaded correctly
            if (typeof API_BASE_URL === 'undefined') {
                alert('CRITICAL ERROR: app.js failed to load. The admin panel will not work.\n\nPlease press F12 to open the developer console and check for errors in red.');
                document.getElementById('adminPanel').innerHTML = '<h2 style="color: red; text-align: center; padding: 40px;">Admin Panel failed to load. Check console for errors (F12).</h2>';
                document.getElementById('adminPanel').style.display = 'block';
                return;
            }

            // Verify authentication server-side via JWT cookie
            let authUser;
            try {
                const authRes = await fetch(API_BASE_URL + '/auth/check', { credentials: 'include' });
                if (!authRes.ok) {
                    alert('Access Denied: Please log in first.');
                    window.location.href = 'login.html';
                    return;
                }
                authUser = await authRes.json();
                if (!authUser.isAdmin) {
                    alert('Access Denied: Admin access required.');
                    window.location.href = 'index.html';
                    return;
                }
                localStorage.setItem('userId', authUser.userId);
                localStorage.setItem('username', authUser.username);
                localStorage.setItem('email', authUser.email);
                localStorage.setItem('isAdmin', String(authUser.isAdmin));
            } catch (e) {
                alert('Could not verify session. Please log in again.');
                window.location.href = 'login.html';
                return;
            }

            // Only show the panel if the user is an Admin
            document.getElementById('adminPanel').style.display = 'block';

            document.getElementById('navItemForm').addEventListener('submit', saveNavItem);
            document.getElementById('siteControlsForm').addEventListener('submit', saveWebsiteSettings);

            // Load site structure first so categories/topics are available
            await loadSiteStructure();

            loadMCQs();
            loadStats();
            loadCategories();
            loadSubjects();
            loadNavItems();
            loadUsers();
            loadMessages();
            loadMCQVerifyStatus();

            let mcqSearchTimeout;
            document.getElementById('searchMCQ').addEventListener('keyup', () => {
                clearTimeout(mcqSearchTimeout);
                mcqSearchTimeout = setTimeout(() => applyFilters(), 400);
            });
            document.getElementById('filterCategory').addEventListener('change', loadTopicsForFilter);
            document.getElementById('filterTopic').addEventListener('change', applyFilters);
            document.getElementById('filterEditorialStatus').addEventListener('change', applyFilters);
            document.getElementById('userSearchInput').addEventListener('keyup', () => loadUsers(1));
        });

        window.switchTab = function switchTab(e, tabName) {
            // Hide all tabs
            const tabs = document.querySelectorAll('.tab-content');
            tabs.forEach(tab => tab.classList.remove('active'));

            // Remove active class from all buttons
            const buttons = document.querySelectorAll('.tab-btn');
            buttons.forEach(btn => btn.classList.remove('active'));

            // Show selected tab
            const targetTab = document.getElementById(tabName);
            if (!targetTab) {
                console.error('Tab not found:', tabName);
                return;
            }
            targetTab.classList.add('active');

            // Add active class to clicked button
            if (e && e.target) {
                const btn = e.target.closest('.tab-btn');
                if (btn) btn.classList.add('active');
            }

            // Load PDFs when switching to manage-pdfs tab
            if (tabName === 'manage-pdfs') {
                loadPdfs();
            }

            if (tabName === 'settings') {
                loadWebsiteSettings();
            }

            // Refresh verify categories when switching to verify tab
            if (tabName === 'mcq-verify') {
                loadVerifyCategories();
            }
        }

        async function loadStats() {
            try {
                const statsRes = await fetch(`${API_BASE_URL}/stats`);
                const stats = await statsRes.json();

                let structure = [];
                try {
                    const structRes = await fetch(`${API_BASE_URL}/mcqs-category/all`);
                    structure = await structRes.json();
                } catch(e) { /* structure optional */ }

                const totalTopics = structure.reduce((sum, cat) => sum + (cat.topics ? cat.topics.length : 0), 0);

                let visitorStats = { total: 0, today: 0, week: 0, month: 0 };
                try {
                    const visitorRes = await fetch(`${API_BASE_URL}/visitors/stats`);
                    visitorStats = await visitorRes.json();
                } catch(e) { /* visitor stats optional */ }

                const statsHtml = `
                    <div class="stat-card">
                        <h3>${stats.totalMCQs || 0}</h3>
                        <p>Total Questions</p>
                    </div>
                    <div class="stat-card">
                        <h3>${stats.totalSubjects || 0}</h3>
                        <p>Categories</p>
                    </div>
                    <div class="stat-card">
                        <h3>${totalTopics}</h3>
                        <p>Topics</p>
                    </div>
                    <div class="stat-card" style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 20px; border-radius: 12px; text-align: center;">
                        <h3 style="font-size: 2.5rem; font-weight: 800; margin: 0; text-shadow: 2px 2px 4px rgba(0,0,0,0.3);">${visitorStats.total || 0}</h3>
                        <p style="font-size: 1.2rem; font-weight: 700; margin: 5px 0 0 0; text-shadow: 1px 1px 2px rgba(0,0,0,0.3);">Total Visitors</p>
                    </div>
                    <div class="stat-card" style="background: linear-gradient(135deg, #f093fb 0%, #f5576c 100%); color: white; padding: 20px; border-radius: 12px; text-align: center;">
                        <h3 style="font-size: 2.5rem; font-weight: 800; margin: 0; text-shadow: 2px 2px 4px rgba(0,0,0,0.3);">${visitorStats.today || 0}</h3>
                        <p style="font-size: 1.2rem; font-weight: 700; margin: 5px 0 0 0; text-shadow: 1px 1px 2px rgba(0,0,0,0.3);">Today's Visitors</p>
                    </div>
                    <div class="stat-card" style="background: linear-gradient(135deg, #4facfe 0%, #00f2fe 100%); color: white; padding: 20px; border-radius: 12px; text-align: center;">
                        <h3 style="font-size: 2.5rem; font-weight: 800; margin: 0; text-shadow: 2px 2px 4px rgba(0,0,0,0.3);">${visitorStats.week || 0}</h3>
                        <p style="font-size: 1.2rem; font-weight: 700; margin: 5px 0 0 0; text-shadow: 1px 1px 2px rgba(0,0,0,0.3);">This Week</p>
                    </div>
                `;
                document.getElementById('statsGrid').innerHTML = statsHtml;
            } catch (error) {
                console.error('Error loading stats:', error);
            }
        }

        async function loadMCQs(page = 1) {
            const mcqList = document.getElementById('mcqList');
            if (!mcqList) return;
            
            mcqList.innerHTML = '<p style="text-align: center; color: #999;">Loading questions...</p>';
            try {
                const searchEl = document.getElementById('searchMCQ');
                const categoryEl = document.getElementById('filterCategory');
                const topicEl = document.getElementById('filterTopic');

                const params = new URLSearchParams({
                    page: page,
                    limit: 20,
                    search: searchEl ? searchEl.value : '',
                    category: categoryEl ? categoryEl.value : '',
                    topic: topicEl ? topicEl.value : '',
                    status: document.getElementById('filterEditorialStatus').value
                });

                const response = await fetch(`${API_BASE_URL}/mcqs/admin/all?${params}`);
                if (!response.ok) throw new Error('Failed to fetch MCQs');
                const data = await response.json();
                
                if (!data.mcqs || !Array.isArray(data.mcqs)) {
                    throw new Error('Invalid data format');
                }
                
                allMCQs = data.mcqs;
                currentMCQPage = data.currentPage;
                displayMCQs(allMCQs);
                updateMCQPagination(data.currentPage, data.totalPages, data.total);
            } catch (error) {
                console.error('Error loading MCQs:', error);
                mcqList.innerHTML = '<li style="color: red;">Error loading questions</li>';
            }
        }

        function displayMCQs(mcqs) {
            const mcqList = document.getElementById('mcqList');
            
            if (mcqs.length === 0) {
                mcqList.innerHTML = '<li style="text-align: center; color: #999; padding: 20px;">No questions found</li>';
                return;
            }

            mcqList.innerHTML = mcqs.map(mcq => `
                <li class="mcq-item" style="position: relative;">
                    <input type="checkbox" class="mcq-checkbox" value="${escapeHtml(mcq._id)}" style="position: absolute; top: 15px; left: 15px; width: 18px; height: 18px; cursor: pointer;">
                    <h4 style="margin-left: 30px;">${escapeHtml(mcq.question)}</h4>
                    <p><strong>Category:</strong> ${escapeHtml(mcq.category)}</p>
                    <p><strong>Topic:</strong> ${escapeHtml(mcq.topic)}</p>
                    <p><strong>Difficulty:</strong> <span style="color: ${mcq.difficulty === 'easy' ? '#21cc12' : mcq.difficulty === 'medium' ? '#ff9800' : '#ff6b6b'}">${escapeHtml(mcq.difficulty)}</span></p>
                    <p><strong>Options:</strong> ${mcq.options.length}</p>
                    <p><strong>Editorial status:</strong> ${escapeHtml(mcq.editorialStatus || 'legacy practice')}</p>
                    <div class="mcq-item-actions">
                        <button type="button" class="edit-btn" data-onclick="editMCQ" data-args="['${escapeHtml(mcq._id)}']" title="Edit"><i class="fa-solid fa-edit"></i> Edit</button>
                        <button type="button" class="delete-btn" data-onclick="confirmDeleteMCQ" data-args="['${escapeHtml(mcq._id)}']" title="Delete"><i class="fa-solid fa-trash"></i> Delete</button>
                    </div>
                </li>
            `).join('');
        }

        function applyFilters() {
            loadMCQs(1);
        }

        function updateMCQPagination(current, total, totalCount) {
            document.getElementById('mcqPageInfo').textContent = `Page ${current} of ${total} (${totalCount} questions)`;
            document.getElementById('prevMCQPage').disabled = current <= 1;
            document.getElementById('prevMCQPage').onclick = () => loadMCQs(current - 1);
            document.getElementById('nextMCQPage').disabled = current >= total;
            document.getElementById('nextMCQPage').onclick = () => loadMCQs(current + 1);
        }

        function addOption() {
            const container = document.getElementById('optionsContainer');
            const optionNum = container.children.length + 1;
            const html = `
                <div class="option-item">
                    <input type="text" id="option${optionNum}" name="option" class="option-input" placeholder="Option ${optionNum}" required>
                    <button type="button" data-onclick="removeOption" data-args="[this]">Remove</button>
                </div>
            `;
            const div = document.createElement('div');
            div.innerHTML = html;
            container.appendChild(div.firstElementChild);
        }

        function removeOption(btn) {
            const container = document.getElementById('optionsContainer');
            if (container.children.length > 2) {
                btn.parentElement.remove();
            } else {
                showError('You must have at least 2 options');
            }
        }

        window.submitMCQ = async function(e) {
            if (e && e.preventDefault) e.preventDefault();

            const submitBtn = document.getElementById('submitMCQBtn');

            const options = Array.from(document.querySelectorAll('#optionsContainer .option-input'))
                .map(input => input.value.trim())
                .filter(val => val !== '');

            if (options.length < 2) {
                showError('Please provide at least 2 options.');
                return;
            }

            const correctAnswerRaw = document.getElementById('correctAnswer').value.trim();
            const correctAnswer = parseInt(correctAnswerRaw);
            if (correctAnswerRaw === '' || isNaN(correctAnswer) || correctAnswer < 0 || correctAnswer >= options.length) {
                showError(`Correct answer must be between 0 and ${options.length - 1}.`);
                return;
            }

            const category = document.getElementById('category').value;
            if (!category) {
                showError('Please select a category.');
                return;
            }

            let topicValue = document.getElementById('topic').value;
            let isNewTopic = false;
            if (topicValue === '__NEW__') {
                topicValue = document.getElementById('newTopicInput').value.trim();
                isNewTopic = true;
            }
            if (!topicValue) {
                showError('Please select or enter a topic.');
                return;
            }

            if (isNewTopic && topicValue) {
                const subjectId = subjectIdMap[category];
                if (subjectId) {
                    try {
                        await fetch(`${API_BASE_URL}/subjects/${subjectId}/topics`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ name: topicValue })
                        });
                    } catch (err) {
                        console.error('Error adding topic:', err);
                    }
                }
            }

            const mcqData = {
                category,
                topic: topicValue,
                question: document.getElementById('question').value.trim(),
                options,
                correctAnswer,
                explanation: document.getElementById('explanation').value.trim(),
                difficulty: document.getElementById('difficulty').value,
                examOnly: document.getElementById('examOnly').checked
            };

            if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = editingId ? 'Updating...' : 'Adding...'; }

            const userId = localStorage.getItem('userId');
            if (!userId) {
                showError('ERROR: Not logged in!');
                window.location.href = 'login.html';
                return;
            }
            const user = getCurrentUser();

            try {
                const isEditing = !!editingId;
                const url = isEditing ? `${API_BASE_URL}/mcqs/${editingId}` : `${API_BASE_URL}/mcqs`;
                const method = isEditing ? 'PUT' : 'POST';

                const response = await fetch(url, {
                    method: method,
                    headers: { 'Content-Type': 'application/json', 'X-User-ID': user.userId },
                    body: JSON.stringify(mcqData)
                });

                if (response.ok) {
                    showSuccess(isEditing ? 'MCQ updated successfully!' : 'Draft saved for review.');
                    if (isEditing) {
                        cancelEdit();
                    } else {
                        document.getElementById('addMCQForm').reset();
                    }
                    loadCategories();
                    loadMCQs();
                    loadStats();
                } else {
                    const err = await response.json().catch(() => ({}));
                    showError('Failed: ' + (err.message || `Error ${response.status}`));
                }
            } catch (error) {
                showError('Network error: ' + error.message);
            } finally {
                if (submitBtn) { submitBtn.disabled = false; submitBtn.innerHTML = editingId ? '<i class="fa-solid fa-save"></i> Update MCQ' : '<i class="fa-solid fa-plus"></i> Save Draft'; }
            }
        }

        async function confirmDeleteMCQ(id) {
            if (!confirm('Are you sure you want to delete this question?')) return;
            const user = getCurrentUser();

            try {
                const response = await fetch(`${API_BASE_URL}/mcqs/${id}`, {
                    method: 'DELETE',
                    headers: { 'X-User-ID': user.userId }
                });

                if (response.ok) {
                    showSuccess('Question deleted successfully!');
                    loadMCQs();
                    loadStats();
                } else {
                    showError('Failed to delete question');
                }
            } catch (error) {
                showError('Error: ' + error.message);
            }
        }

        function toggleSelectAllMCQs(checkbox) {
            const mcqCheckboxes = document.querySelectorAll('.mcq-checkbox');
            mcqCheckboxes.forEach(cb => cb.checked = checkbox.checked);
        }

        async function deleteSelectedMCQs() {
            const checkboxes = document.querySelectorAll('.mcq-checkbox:checked');
            const ids = Array.from(checkboxes).map(cb => cb.value);
            
            if (ids.length === 0) {
                showError('Please select questions to delete.');
                return;
            }

            if (!confirm(`Are you sure you want to delete ${ids.length} question(s)?`)) return;
            const user = getCurrentUser();

            try {
                const response = await fetch(`${API_BASE_URL}/mcqs/bulk-delete`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-User-ID': user.userId },
                    body: JSON.stringify({ ids })
                });

                if (response.ok) {
                    const result = await response.json();
                    showSuccess(`${result.deletedCount} question(s) deleted successfully!`);
                    document.getElementById('selectAllMCQs').checked = false;
                    loadMCQs();
                    loadStats();
                } else {
                    showError('Failed to delete questions');
                }
            } catch (error) {
                showError('Error: ' + error.message);
            }
        }

        let viewEditingId = null;

        window.editMCQ = async function(id) {
            try {
                const response = await fetch(`${API_BASE_URL}/mcqs/admin/${id}`);
                if (!response.ok) throw new Error('Failed to fetch MCQ');
                const mcq = await response.json();

                const section = document.getElementById('viewEditSection');
                section.style.display = 'block';

                const catSelect = document.getElementById('viewEditCategory');
                if (catSelect) {
                    const currentVal = mcq.category || '';
                    const options = catSelect.options;
                    for (let i = 0; i < options.length; i++) {
                        if (options[i].value === currentVal) {
                            options[i].selected = true;
                            break;
                        }
                    }
                }

                const topicSelect = document.getElementById('viewEditTopic');
                if (topicSelect) {
                    topicSelect.innerHTML = '<option value="">Select Topic</option>';
                    const catTopics = siteStructure[mcq.category] || [];
                    catTopics.forEach(t => {
                        const opt = document.createElement('option');
                        opt.value = t; opt.textContent = t;
                        if (t === mcq.topic) opt.selected = true;
                        topicSelect.appendChild(opt);
                    });
                }

                document.getElementById('viewEditQuestion').value = mcq.question || '';

                const optionsContainer = document.getElementById('viewEditOptions');
                optionsContainer.innerHTML = '';
                mcq.options.forEach((opt, i) => {
                    const div = document.createElement('div');
                    div.className = 'option-item';
                    div.style.marginBottom = '8px';
                    div.innerHTML = `<input type="text" class="view-edit-option" data-index="${i}" value="${escapeHtml(opt)}" style="flex:1;padding:10px;border:1px solid var(--border);border-radius:4px;"> <button type="button" class="remove-edit-option" data-index="${i}" style="padding:10px 15px;background:var(--wrong);color:white;border:none;border-radius:4px;cursor:pointer;">Remove</button>`;
                    optionsContainer.appendChild(div);
                });

                document.getElementById('viewEditCorrect').value = mcq.correctAnswer;
                document.getElementById('viewEditDifficulty').value = mcq.difficulty || 'easy';
                document.getElementById('viewEditExplanation').value = mcq.explanation || '';
                document.getElementById('viewEditSource').value = mcq.source || '';
                const status = document.getElementById('viewEditStatus');
                status.options[0].disabled = Boolean(mcq.editorialStatus);
                status.value = mcq.editorialStatus ? 'draft' : '';
                status.dataset.version = mcq.__v || 0;
                const audience = mcq.examOnly ? 'exam mode' : 'public practice';
                document.getElementById('viewEditAudience').textContent = `Current status: ${mcq.editorialStatus || 'legacy practice'}. Audience: ${audience}.`;

                viewEditingId = id;

                section.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                showSuccess('MCQ loaded for editing');
            } catch (error) {
                showError('Error loading MCQ: ' + error.message);
            }
        };

        document.getElementById('viewEditOptions').addEventListener('click', function(e) {
            if (e.target.classList.contains('remove-edit-option')) {
                e.target.parentElement.remove();
            }
        });

        document.getElementById('viewEditCancelBtn').addEventListener('click', function() {
            document.getElementById('viewEditSection').style.display = 'none';
            viewEditingId = null;
        });

        const viewEditCat = document.getElementById('viewEditCategory');
        if (viewEditCat) {
            viewEditCat.addEventListener('change', function() {
                const topicSelect = document.getElementById('viewEditTopic');
                topicSelect.innerHTML = '<option value="">Select Topic</option>';
                const subjects = siteStructure[this.value];
                if (subjects) {
                    subjects.forEach(t => {
                        const opt = document.createElement('option');
                        opt.value = t; opt.textContent = t;
                        topicSelect.appendChild(opt);
                    });
                }
            });
        }

        document.getElementById('viewEditSaveBtn').addEventListener('click', async function() {
            const id = viewEditingId;
            if (!id) { showError('No MCQ is being edited'); return; }

            const optionInputs = document.querySelectorAll('#viewEditOptions .view-edit-option');
            const options = Array.from(optionInputs).map(inp => inp.value.trim()).filter(v => v !== '');
            if (options.length < 2) { showError('Please provide at least 2 options.'); return; }

            const correctAnswer = parseInt(document.getElementById('viewEditCorrect').value);
            if (isNaN(correctAnswer) || correctAnswer < 0 || correctAnswer >= options.length) {
                showError('Correct answer must be between 0 and ' + (options.length - 1));
                return;
            }

            const category = document.getElementById('viewEditCategory').value;
            if (!category) { showError('Please select a category.'); return; }

            const topic = document.getElementById('viewEditTopic').value;
            if (!topic) { showError('Please select a topic.'); return; }

            const status = document.getElementById('viewEditStatus');
            const data = {
                category,
                topic,
                question: document.getElementById('viewEditQuestion').value.trim(),
                options,
                correctAnswer,
                difficulty: document.getElementById('viewEditDifficulty').value,
                explanation: document.getElementById('viewEditExplanation').value.trim(),
                source: document.getElementById('viewEditSource').value.trim(),
                editorialStatus: status.value || undefined,
                version: Number(status.dataset.version)
            };

            try {
                const btn = document.getElementById('viewEditSaveBtn');
                btn.disabled = true; btn.textContent = 'Saving...';
                const res = await fetch(`${API_BASE_URL}/mcqs/${id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(data)
                });
                if (!res.ok) throw new Error((await res.json()).message || 'Failed to update MCQ');
                showSuccess('MCQ updated successfully!');
                document.getElementById('viewEditSection').style.display = 'none';
                viewEditingId = null;
                loadMCQs();
            } catch (err) {
                showError('Error updating MCQ: ' + err.message);
            } finally {
                const btn = document.getElementById('viewEditSaveBtn');
                btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-save"></i> Save Changes';
            }
        });

        function cancelEdit() {
            document.getElementById('addMCQForm').reset();
            document.getElementById('optionsContainer').innerHTML = `
                <div class="option-item">
                    <input type="text" id="option0" name="option" class="option-input" placeholder="Option 1" required>
                    <button type="button" data-onclick="removeOption" data-args="[this]">Remove</button>
                </div>
                <div class="option-item">
                    <input type="text" id="option1" name="option" class="option-input" placeholder="Option 2" required>
                    <button type="button" data-onclick="removeOption" data-args="[this]">Remove</button>
                </div>
                <div class="option-item">
                    <input type="text" id="option2" name="option" class="option-input" placeholder="Option 3" required>
                    <button type="button" data-onclick="removeOption" data-args="[this]">Remove</button>
                </div>
                <div class="option-item">
                    <input type="text" id="option3" name="option" class="option-input" placeholder="Option 4" required>
                    <button type="button" data-onclick="removeOption" data-args="[this]">Remove</button>
                </div>`;
            document.getElementById('topic').innerHTML = '<option value="">Select Topic</option><option value="__NEW__" style="font-weight: bold; color: var(--primary);">+ Add New Topic</option>';
            document.getElementById('newTopicInput').style.display = 'none';
            editingId = null;
            const submitBtn = document.getElementById('submitMCQBtn');
            submitBtn.innerHTML = '<i class="fa-solid fa-plus"></i> Add MCQ';
            document.getElementById('add-mcq').querySelector('h3').textContent = 'Add New MCQ Question';
            const cancelBtn = document.getElementById('cancelEditBtn');
            if (cancelBtn) cancelBtn.style.display = 'none';
        }

        function showSuccess(message) {
            const div = document.getElementById('successMessage');
            div.textContent = message;
            div.style.display = 'block';
            setTimeout(() => div.style.display = 'none', 5000);
        }

        function showError(message) {
            const div = document.getElementById('errorMessage');
            div.textContent = message;
            div.style.display = 'block';
            setTimeout(() => div.style.display = 'none', 5000);
        }

        async function loadSiteStructure() {
            try {
                const response = await fetch(`${API_BASE_URL}/subjects`);
                if (!response.ok) throw new Error('Failed to fetch subjects');
                const subjects = await response.json();

                const structure = {};
                subjectIdMap = {};
                subjects.forEach(subject => {
                    structure[subject.name] = subject.topics ? subject.topics.map(t => t.name) : [];
                    subjectIdMap[subject.name] = subject._id;
                });

                siteStructure = structure;
            } catch (error) {
                console.error('Error loading site structure:', error);
            }
        }

        async function loadCategories() {
            const categorySelect = document.getElementById('category');
            const filterCategorySelect = document.getElementById('filterCategory');
            const viewEditCategory = document.getElementById('viewEditCategory');

            categorySelect.innerHTML = '<option value="">Loading...</option>';
            filterCategorySelect.innerHTML = '<option value="">Loading...</option>';

            if (Object.keys(siteStructure).length === 0) {
                await loadSiteStructure();
            }

            categorySelect.innerHTML = '<option value="">Select Category</option>';
            filterCategorySelect.innerHTML = '<option value="">All Categories</option>';
            if (viewEditCategory) viewEditCategory.innerHTML = '<option value="">Select Category</option>';

            const categories = Object.keys(siteStructure).sort();

            if (categories.length === 0) {
                const option = new Option('No categories found — add a Subject first', '');
                option.disabled = true;
                categorySelect.add(option);
                return;
            }

            categories.forEach(category => {
                categorySelect.add(new Option(category, category));
                filterCategorySelect.add(new Option(category, category));
                if (viewEditCategory) viewEditCategory.add(new Option(category, category));
            });

            // Refresh topics if a category is already selected
            if (categorySelect.value) loadTopics();
        }

        async function refreshSubjects() {
            await Promise.all([loadSubjects(), loadSiteStructure()]);
            await loadCategories();
        }

        function loadTopics() {
            const category = document.getElementById('category').value;
            const topicSelect = document.getElementById('topic');
            
            // Reset select but keep the "Add New" option
            topicSelect.innerHTML = '<option value="">Select Topic</option><option value="__NEW__" style="font-weight: bold; color: #667eea;">+ Add New Topic</option>';
            
            // Hide new topic input
            document.getElementById('newTopicInput').style.display = 'none';

            if (!category || !siteStructure[category]) return;

            const topics = siteStructure[category].sort();
            topics.forEach(topic => {
                const option = document.createElement('option');
                option.value = topic;
                option.textContent = topic;
                topicSelect.insertBefore(option, topicSelect.lastElementChild);
            });
        }

        function loadTopicsForFilter() {
            const category = document.getElementById('filterCategory').value;
            const topicSelect = document.getElementById('filterTopic');
            topicSelect.innerHTML = '<option value="">All Topics</option>';

            if (!category || !siteStructure[category]) return;

            const topics = siteStructure[category].sort();
            topics.forEach(topic => {
                topicSelect.add(new Option(topic, topic));
            });
            
            applyFilters();
        }

        function checkNewTopic(select) {
            const input = document.getElementById('newTopicInput');
            const label = document.querySelector('label[for="newTopicInput"]');
            if (select.value === '__NEW__') {
                input.style.display = 'block';
                if (label) label.style.display = 'block';
                input.required = true;
                input.focus();
            } else {
                input.style.display = 'none';
                if (label) label.style.display = 'none';
                input.required = false;
            }
        }

        function updateFileName() {
            const input = document.getElementById('csvFileInput');
            const span = document.getElementById('fileName');
            if (input.files.length > 0) {
                span.textContent = input.files[0].name;
            } else {
                span.textContent = 'No file selected';
            }
        }

        function downloadTemplate() {
            const headers = ['Category', 'Topic', 'Question', 'Option1', 'Option2', 'Option3', 'Option4', 'CorrectAnswerIndex', 'Difficulty', 'Explanation'];
            const sample = ['General Knowledge', 'Science', 'What is H2O?', 'Water', 'Gold', 'Silver', 'Iron', '0', 'easy', 'H2O is the chemical formula for water.'];
            const csvContent = "data:text/csv;charset=utf-8," + headers.join(",") + "\n" + sample.join(",");
            const encodedUri = encodeURI(csvContent);
            const link = document.createElement("a");
            link.setAttribute("href", encodedUri);
            link.setAttribute("download", "mcq_template.csv");
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        }

        function triggerCsvUpload() {
            document.getElementById('csvFileInput').click();
        }

        function uploadBulkMCQs() {
            const input = document.getElementById('csvFileInput');
            if (input.files.length === 0) {
                showError('Please select a CSV file first.');
                return;
            }

            const file = input.files[0];
            
            // Reset UI
            document.getElementById('bulkProgress').style.display = 'block';
            document.getElementById('processedCount').textContent = '0';
            document.getElementById('totalCount').textContent = '...';
            document.getElementById('bulkProgressBar').style.width = '0%';
            const log = document.getElementById('bulkLog');
            log.innerHTML = '';

            Papa.parse(file, {
                header: true,
                skipEmptyLines: true,
                complete: async function(results) {
                    const data = results.data;
                    const total = data.length;
                    document.getElementById('totalCount').textContent = total;
                    
                    let successCount = 0;
                    let failCount = 0;
                    const user = getCurrentUser();

                    for (let i = 0; i < total; i++) {
                        const row = data[i];
                        try {
                            // Validate and format
                            if (!row.Question || !row.Option1 || !row.Option2 || !/^\d+$/.test(row.CorrectAnswerIndex || '')) {
                                throw new Error('Missing required fields');
                            }

                            const options = [row.Option1, row.Option2];
                            if (row.Option3) options.push(row.Option3);
                            if (row.Option4) options.push(row.Option4);

                            const mcqData = {
                                category: row.Category || 'Uncategorized',
                                topic: row.Topic || 'General',
                                question: row.Question,
                                options: options,
                                correctAnswer: Number(row.CorrectAnswerIndex),
                                difficulty: row.Difficulty || 'medium',
                                explanation: row.Explanation || '',
                                source: row.Source || ''
                            };

                            // API Call
                            const response = await fetch(`${API_BASE_URL}/mcqs`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json', 'X-User-ID': user.userId },
                                body: JSON.stringify(mcqData)
                            });

                            if (!response.ok) throw new Error((await response.json()).message || 'Could not save draft');
                            
                            successCount++;
                            const logDiv = document.createElement('div');
                            logDiv.style.color = 'green';
                            logDiv.textContent = `✓ Row ${i+1}: Added "${(row.Question || '').substring(0, 30)}..."`;
                            log.appendChild(logDiv);

                        } catch (err) {
                            failCount++;
                            const logDiv = document.createElement('div');
                            logDiv.style.color = 'red';
                            logDiv.textContent = `✗ Row ${i+1}: ${err.message}`;
                            log.appendChild(logDiv);
                        }

                        // Update Progress
                        const percent = ((i + 1) / total) * 100;
                        document.getElementById('bulkProgressBar').style.width = `${percent}%`;
                        document.getElementById('processedCount').textContent = i + 1;
                    }

                    const summaryDiv = document.createElement('div');
                    summaryDiv.style.fontWeight = 'bold';
                    summaryDiv.style.marginTop = '10px';
                    summaryDiv.textContent = `Completed: ${successCount} successful, ${failCount} failed.`;
                    log.appendChild(summaryDiv);
                    
                    // Refresh lists
                    loadCategories();
                    loadMCQs();
                    loadStats();
                },
                error: function(err) {
                    showError('Error parsing CSV: ' + err.message);
                }
            });
        }

        // Add event listener for category change
        document.getElementById('category').addEventListener('change', loadTopics);

        function goBack() {
            window.location.href = 'index.html';
        }

        async function loadSubjects() {
            const container = document.getElementById('subjectsListContainer');
            if (!container) return;
            container.innerHTML = '<p style="text-align: center; color: #999;">Loading subjects...</p>';
            try {
                const response = await fetch(`${API_BASE_URL}/subjects`);
                if (!response.ok) throw new Error('Failed to fetch subjects');
                const subjects = await response.json();

                if (!subjects || subjects.length === 0) {
                    container.innerHTML = '<p style="text-align: center; color: #999;">No subjects found. Add one above.</p>';
                    return;
                }

                container.innerHTML = subjects.map(subject => `
                    <div class="subject-item">
                        <div class="subject-header">
                            <div>
                                <strong style="font-size: 1.1em;">${escapeHtml(subject.name)}</strong>
                                <div style="font-size: 0.9em; color: #666;">${escapeHtml(subject.description || '')}</div>
                            </div>
                            <div>
                                <button data-onclick="editSubject" data-args="['${subject._id}']" class="edit-btn" style="padding: 5px 10px; font-size: 12px; margin-right: 5px;">Edit</button>
                                <button data-onclick="openSubjectGuide" data-args="['${subject._id}']" class="edit-btn" style="padding: 5px 10px; font-size: 12px; margin-right: 5px;">Subject guide</button>
                                <button data-onclick="deleteSubject" data-args="['${subject._id}']" class="delete-btn" style="padding: 5px 10px; font-size: 12px;">Delete</button>
                            </div>
                        </div>
                        <div class="topic-list">
                            <div style="display: flex; gap: 10px; margin-bottom: 10px;">
                                <input type="text" id="topic-input-${subject._id}" placeholder="New Topic Name" style="padding: 5px; border: 1px solid #ddd; border-radius: 4px; flex: 1;">
                                <button data-onclick="addTopic" data-args="['${subject._id}']" class="btn-secondary" style="padding: 5px 10px; font-size: 12px;">Add Topic</button>
                            </div>
                            ${subject.topics && subject.topics.length > 0 ? subject.topics.map(topic => {
                                const topicName = typeof topic === 'string' ? topic : topic.name;
                                const topicIdentifier = topic._id || encodeURIComponent(topicName).replace(/'/g, '%27');
                                return `
                                <div class="topic-item" id="topic-item-${topicIdentifier}">
                                    <span class="topic-name">${escapeHtml(topicName)}</span>
                                    <div>
                                        <button data-onclick="openTopicGuide" data-args="['${subject._id}', '${topicIdentifier}']" class="edit-btn">Topic guide</button>
                                        <button data-onclick="enableEditTopic" data-args="['${subject._id}', '${topicIdentifier}']" style="color: #4ecdc4; background: none; border: none; cursor: pointer; margin-right: 5px;"><i class="fa-solid fa-pen"></i></button>
                                        <button data-onclick="deleteTopic" data-args="['${subject._id}', '${topicIdentifier}']" style="color: #ff6b6b; background: none; border: none; cursor: pointer;"><i class="fa-solid fa-trash"></i></button>
                                    </div>
                                </div>
                            `}).join('') : '<div style="color: #999; font-size: 0.9em; font-style: italic;">No topics yet</div>'}
                        </div>
                    </div>
                `).join('');
            } catch (error) {
                console.error('Error loading subjects:', error);
                container.innerHTML = `<p style="text-align: center; color: red;">Could not load subjects. Please try again.</p>`;
            }
        }

        const guideForm = document.getElementById('guideFields');
        const guideTextFields = {
            subject: ['label', 'h1', 'intro', 'examRelevance', 'conceptsHeading', 'benefits', 'seoTitle', 'seoDescription', 'lastReviewed'],
            topic: ['summary', 'seoDescription', 'lastReviewed']
        };
        const guideLists = ['exams', 'facts', 'preparation', 'relatedSubjects'];
        const guidePairs = { concepts: 'key concepts', faqs: 'FAQs', references: 'references' };
        const lines = value => value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
        const guideParagraphs = value => value.split(/\r?\n[ \t]*\r?\n/).map(paragraph => paragraph.trim()).filter(Boolean);

        function guideButtons() {
            return [...guideForm.querySelectorAll('[data-onclick="saveSubjectGuide"]')];
        }

        function updateGuideWords() {
            if (!activeGuide) return;
            const { elements } = guideForm;
            const text = activeGuide.type === 'subject' ? elements.overview.value : elements.summary.value + ' ' + elements.paragraphs.value;
            const count = (text.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) || []).length;
            document.getElementById('guideWords').textContent = `${count} words. At least 200 words required to publish. Use a blank line between paragraphs.`;
        }

        guideForm.addEventListener('input', updateGuideWords);
        guideForm.addEventListener('submit', event => event.preventDefault());

        function openSubjectGuide(id) {
            return openGuide(`${API_BASE_URL}/subjects/${id}/guide`, 'subject');
        }

        function openTopicGuide(id, topicIdentifier) {
            return openGuide(`${API_BASE_URL}/subjects/${id}/topics/${topicIdentifier}/guide`, 'topic');
        }

        async function openGuide(url, type) {
            const request = ++guideRequest;
            activeGuide = null;
            const editor = document.getElementById('subjectGuideEditor');
            const status = document.getElementById('subjectGuideStatus');
            const heading = document.getElementById('subjectGuideHeading');
            editor.hidden = false;
            guideForm.hidden = true;
            editor.scrollIntoView();
            heading.textContent = type === 'topic' ? 'Topic guide' : 'Subject guide';
            status.textContent = 'Loading guide…';
            try {
                const response = await fetch(url);
                const data = await response.json();
                if (!response.ok) throw new Error(data.message || 'Could not load the guide.');
                if (request !== guideRequest) return;
                const { name, subjectName, topics, draft, published } = data;
                const guide = draft || published || {};
                activeGuide = { type, url, source: guide, topics: new Set(topics || []) };
                heading.textContent = type === 'topic' ? `${subjectName} / ${name} topic guide` : `${name} subject guide`;
                const { elements } = guideForm;
                guideForm.reset();
                for (const field of guideTextFields[type]) elements[field].value = guide[field] || '';
                elements.lastReviewed.value = draft?.lastReviewed || '';
                if (type === 'subject') {
                    elements.overview.value = (guide.overview || []).join('\n\n');
                    for (const field of guideLists) elements[field].value = (guide[field] || []).join('\n');
                    for (const field of Object.keys(guidePairs)) {
                        elements[field].value = (guide[field] || []).map(pair => pair.join(' | ')).join('\n');
                    }
                } else {
                    elements.paragraphs.value = (guide.paragraphs || []).join('\n\n');
                }
                guideForm.querySelectorAll('[data-guide-subject], [data-guide-topic]').forEach(group => {
                    group.hidden = !group.hasAttribute('data-guide-' + type);
                });
                guideButtons().forEach(button => { button.disabled = false; });
                guideForm.hidden = false;
                status.textContent = draft ? 'Editing a saved draft.' : published ? 'Editing a copy of the published guide.' : 'Editing a new guide.';
                updateGuideWords();
                elements[type === 'subject' ? 'intro' : 'summary'].focus({ preventScroll: true });
            } catch (error) {
                if (request === guideRequest) status.textContent = error.message;
            }
        }

        function closeSubjectGuide() {
            guideRequest++;
            activeGuide = null;
            document.getElementById('subjectGuideEditor').hidden = true;
        }

        function guideContent({ type, source, topics }) {
            const { elements } = guideForm;
            const content = { ...source };
            for (const field of guideTextFields[type]) content[field] = elements[field].value.trim();
            if (type === 'topic') {
                content.paragraphs = guideParagraphs(elements.paragraphs.value);
                return content;
            }
            content.overview = guideParagraphs(elements.overview.value);
            for (const field of guideLists) content[field] = lines(elements[field].value);
            for (const [field, label] of Object.entries(guidePairs)) {
                content[field] = lines(elements[field].value).map(value => {
                    const pipe = value.indexOf('|');
                    if (pipe === -1 || !value.slice(0, pipe).trim() || !value.slice(pipe + 1).trim()) {
                        throw new Error(`Write each entry in ${label} with both fields separated by |.`);
                    }
                    return [value.slice(0, pipe).trim(), value.slice(pipe + 1).trim()];
                });
            }
            if (content.topics) content.topics = content.topics.filter(([name, summary]) => topics.has(name) && summary.trim());
            if (content.topicDetails) content.topicDetails = content.topicDetails.filter(([name]) => topics.has(name));
            return content;
        }

        async function saveSubjectGuide(publicationStatus) {
            if (!activeGuide) return;
            const request = guideRequest;
            const status = document.getElementById('subjectGuideStatus');
            const buttons = guideButtons();
            buttons.forEach(button => { button.disabled = true; });
            status.textContent = 'Saving guide…';
            try {
                const content = guideContent(activeGuide);
                const response = await fetch(activeGuide.url, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ status: publicationStatus, content })
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.message || 'Could not save the guide.');
                if (request === guideRequest) {
                    activeGuide.source = data.content;
                    status.textContent = data.status === 'published' ? 'Guide published.' : 'Draft saved.';
                }
            } catch (error) {
                if (request === guideRequest) status.textContent = error.message;
            } finally {
                if (request === guideRequest) buttons.forEach(button => { button.disabled = false; });
            }
        }

        async function addSubject() {
            const name = document.getElementById('newSubjectName').value.trim();
            const description = document.getElementById('newSubjectDesc').value.trim();
            if (!name) return showError('Subject name is required');
            const user = getCurrentUser();

            const url = editingSubjectId ? `${API_BASE_URL}/subjects/${editingSubjectId}` : `${API_BASE_URL}/subjects`;
            const method = editingSubjectId ? 'PUT' : 'POST';

            try {
                const response = await fetch(url, {
                    method: method,
                    headers: { 'Content-Type': 'application/json', 'X-User-ID': user.userId },
                    body: JSON.stringify({ name, description })
                });
                if (response.ok) {
                    const added = method === 'POST' ? await response.json() : null;
                    showSuccess(editingSubjectId ? 'Subject updated successfully' : 'Subject added successfully');
                    resetSubjectForm();
                    await refreshSubjects();
                    if (added?._id) await openSubjectGuide(added._id);
                } else {
                    const result = await response.json().catch(() => ({}));
                    showError(result.message || (editingSubjectId ? 'Failed to update subject' : 'Failed to add subject'));
                }
            } catch (e) { showError(e.message); }
        }

        async function editSubject(id) {
            try {
                const response = await fetch(`${API_BASE_URL}/subjects/${id}`);
                if (!response.ok) throw new Error('Subject not found');
                const subject = await response.json();

                document.getElementById('newSubjectName').value = subject.name;
                document.getElementById('newSubjectDesc').value = subject.description || '';
                editingSubjectId = id;

                const addButton = document.querySelector('#manage-subjects button[data-onclick="addSubject"]');
                if (addButton) {
                    addButton.innerHTML = '<i class="fa-solid fa-save"></i> Update Subject';
                }

                if (!document.getElementById('cancelSubjectEditBtn')) {
                    const cancelBtn = document.createElement('button');
                    cancelBtn.id = 'cancelSubjectEditBtn';
                    cancelBtn.textContent = 'Cancel';
                    cancelBtn.className = 'btn-secondary';
                    cancelBtn.style.marginLeft = '10px';
                    cancelBtn.onclick = resetSubjectForm;
                    if (addButton && addButton.parentNode) {
                        addButton.parentNode.appendChild(cancelBtn);
                    }
                }

                document.getElementById('newSubjectName').focus();
                document.getElementById('manage-subjects').scrollIntoView({ behavior: 'smooth' });
            } catch (error) {
                showError('Failed to load subject for editing: ' + error.message);
            }
        }

        function resetSubjectForm() {
            document.getElementById('newSubjectName').value = '';
            document.getElementById('newSubjectDesc').value = '';
            editingSubjectId = null;

            const addButton = document.querySelector('#manage-subjects .btn-primary');
            addButton.innerHTML = '<i class="fa-solid fa-plus"></i> Add Subject';

            const cancelBtn = document.getElementById('cancelSubjectEditBtn');
            if (cancelBtn) cancelBtn.remove();
        }

        async function deleteSubject(id) {
            if (!confirm('Delete this subject and all its topics?')) return;
            const user = getCurrentUser();
            try {
                const response = await fetch(`${API_BASE_URL}/subjects/${id}`, {
                    method: 'DELETE',
                    headers: { 'X-User-ID': user.userId }
                });
                if (!response.ok) throw new Error((await response.json()).message);
                showSuccess('Subject deleted');
                if (editingSubjectId === id) resetSubjectForm();
                await refreshSubjects();
            } catch (e) { showError(e.message); }
        }

        async function addTopic(subjectId) {
            const input = document.getElementById(`topic-input-${subjectId}`);
            const name = input.value.trim();
            if (!name) return showError('Topic name is required');
            const user = getCurrentUser();

            try {
                const response = await fetch(`${API_BASE_URL}/subjects/${subjectId}/topics`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-User-ID': user.userId },
                    body: JSON.stringify({ name })
                });
                if (!response.ok) throw new Error((await response.json()).message);
                const added = await response.json();
                showSuccess('Topic added');
                await refreshSubjects();
                if (added?._id) await openTopicGuide(subjectId, added._id);
            } catch (e) { showError(e.message); }
        }

        async function deleteTopic(subjectId, topicId) {
            if (!confirm('Delete this topic?')) return;
            const user = getCurrentUser();
            if (!user || !user.userId) {
                showError('Please login again - session expired');
                setTimeout(() => window.location.href = 'login.html', 2000);
                return;
            }
            // Decode if it was URI-encoded in data-args (for topic names with special chars)
            const decodedTopicId = decodeURIComponent(topicId);
            try {
                const response = await fetch(`${API_BASE_URL}/subjects/${subjectId}/topics/${encodeURIComponent(decodedTopicId)}`, { 
                    method: 'DELETE'
                });
                const text = await response.text();
                if (response.ok) {
                    showSuccess('Topic deleted');
                    await refreshSubjects();
                } else {
                    showError('Failed to delete topic: ' + text);
                }
            } catch (e) { 
                showError(e.message); 
            }
        }

        function enableEditTopic(subjectId, topicId) {
            const item = document.getElementById(`topic-item-${topicId}`);
            const currentName = item.querySelector('.topic-name').textContent;
            
            item.innerHTML = `
                <input type="text" id="edit-topic-input-${topicId}" value="${escapeHtml(currentName)}" style="padding: 5px; border: 1px solid #ddd; border-radius: 4px; flex: 1;">
                <div>
                    <button data-onclick="saveEditTopic" data-args="['${subjectId}', '${topicId}']" style="color: #21cc12; background: none; border: none; cursor: pointer; margin-right: 5px;"><i class="fa-solid fa-check"></i></button>
                    <button data-onclick="loadSubjects" style="color: #ff6b6b; background: none; border: none; cursor: pointer;"><i class="fa-solid fa-times"></i></button>
                </div>
            `;
            setTimeout(() => document.getElementById(`edit-topic-input-${topicId}`).focus(), 0);
        }

        async function saveEditTopic(subjectId, topicId) {
            const decodedTopicId = decodeURIComponent(topicId);
            const input = document.getElementById(`edit-topic-input-${topicId}`);
            const name = input.value;
            if (!name) return;

            try {
                const response = await fetch(`${API_BASE_URL}/subjects/${subjectId}/topics/${encodeURIComponent(decodedTopicId)}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name })
                });
                
                if (response.ok) {
                    showSuccess('Topic updated');
                    await refreshSubjects();
                } else {
                    const data = await response.json();
                    showError(data.message || 'Failed to update topic');
                }
            } catch (e) { showError(e.message); }
        }

        // --- NAVIGATION MANAGEMENT FUNCTIONS ---

        let navigationItems = [];

        async function loadNavItems() {
            const container = document.getElementById('navItemsListContainer');
            container.innerHTML = '<p style="text-align: center; color: #999;">Loading navigation items...</p>';
            try {
                const response = await fetch(`${API_BASE_URL}/navitems`);
                if (!response.ok) throw new Error('Failed to fetch');
                navigationItems = await response.json();

                if (navigationItems.length === 0) {
                    container.innerHTML = '<p style="text-align: center; color: #999;">No navigation links found. Add one above.</p>';
                    return;
                }

                container.innerHTML = navigationItems.map(item => {
                    const safeId = escapeHtml(item._id);
                    const safeName = escapeHtml(item.name);
                    const safeIcon = escapeHtml(item.icon || '');
                    const safePath = escapeHtml(item.path);
                    return `
                    <div class="subject-item">
                        <div class="subject-header">
                            <div>
                                <strong style="font-size: 1.1em;"><i class="${safeIcon}"></i> ${safeName}</strong>
                                <div class="admin-nav-detail">${safePath} · Order ${Number(item.order) || 0}</div>
                            </div>
                            <div>
                                <button data-onclick="editNavItem" data-args="['${safeId}']" class="edit-btn" style="padding: 5px 10px; font-size: 12px; margin-right: 5px;">Edit</button>
                                <button data-onclick="deleteNavItem" data-args="['${safeId}']" class="delete-btn" style="padding: 5px 10px; font-size: 12px;">Delete</button>
                            </div>
                        </div>
                    </div>
                `}).join('');
            } catch (error) {
                console.error('Error loading nav items:', error);
                container.innerHTML = '<p style="text-align: center; color: red;">Could not load navigation links.</p>';
            }
        }

        function resetNavForm() {
            document.getElementById('navItemForm').reset();
            document.getElementById('navItemId').value = '';
            document.getElementById('saveNavItemBtn').textContent = 'Add Link';
            document.getElementById('cancelNavEditBtn').hidden = true;
            document.getElementById('navFormStatus').textContent = '';
        }

        function editNavItem(id) {
            const item = navigationItems.find(link => link._id === id);
            if (!item) return;
            resetNavForm();
            document.getElementById('navItemId').value = item._id;
            document.getElementById('navItemText').value = item.name;
            document.getElementById('navItemIcon').value = item.icon || '';
            document.getElementById('navItemLink').value = item.path;
            document.getElementById('navItemOrder').value = item.order ?? 0;
            document.getElementById('saveNavItemBtn').textContent = 'Update Link';
            document.getElementById('cancelNavEditBtn').hidden = false;
            document.getElementById('navItemText').focus();
        }

        async function saveNavItem(event) {
            event.preventDefault();
            const form = event.currentTarget;
            const fields = Object.fromEntries(new FormData(form));
            const id = fields.navItemId;
            delete fields.navItemId;
            fields.order = Number(fields.order);
            const button = document.getElementById('saveNavItemBtn');
            const status = document.getElementById('navFormStatus');
            button.disabled = true;
            status.textContent = 'Saving link…';
            try {
                const response = await fetch(`${API_BASE_URL}/navitems${id ? '/' + id : ''}`, {
                    method: id ? 'PUT' : 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(fields)
                });
                const result = await response.json();
                if (!response.ok) throw new Error(result.message);
                resetNavForm();
                status.textContent = id ? 'Link updated.' : 'Link added.';
                await loadNavItems();
            } catch (error) {
                status.textContent = error.message || 'Could not save the link.';
            } finally {
                button.disabled = false;
            }
        }

        async function deleteNavItem(id) {
            if (!confirm('Delete this navigation link?')) return;
            const status = document.getElementById('navFormStatus');
            try {
                const response = await fetch(`${API_BASE_URL}/navitems/${id}`, { method: 'DELETE' });
                if (!response.ok) throw new Error((await response.json()).message);
                if (document.getElementById('navItemId').value === id) resetNavForm();
                status.textContent = 'Link deleted.';
                await loadNavItems();
            } catch (error) {
                status.textContent = error.message || 'Could not delete the link.';
            }
        }

        // --- USER MANAGEMENT FUNCTIONS ---

        async function loadUsers(page = 1) {
            const tbody = document.getElementById('usersListBody');
            const search = document.getElementById('userSearchInput').value;
            tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 20px;">Loading...</td></tr>';

            try {
                const response = await fetch(`${API_BASE_URL}/users?page=${page}&limit=10&search=${encodeURIComponent(search)}`);
                if (!response.ok) throw new Error('Failed to fetch users');
                const data = await response.json();
                const users = data.users;
                currentUserPage = data.currentPage;

                if (users.length === 0) {
                    tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 20px;">No users found</td></tr>';
                    return;
                }

                tbody.innerHTML = users.map(user => `
                    <tr style="border-bottom: 1px solid #eee;">
                        <td style="padding: 12px;">${escapeHtml(user.username)}</td>
                        <td style="padding: 12px;">${escapeHtml(user.email)}</td>
                        <td style="padding: 12px;">
                            <span style="background: ${user.isAdmin ? '#d4edda' : '#e2e3e5'}; color: ${user.isAdmin ? '#155724' : '#383d41'}; padding: 4px 8px; border-radius: 4px; font-size: 12px; font-weight: 600;">
                                ${user.isAdmin ? 'Admin' : 'User'}
                            </span>
                        </td>
                        <td style="padding: 12px;">${new Date(user.createdAt).toLocaleDateString()}</td>
                        <td style="padding: 12px;">
                            ${!user.isAdmin ? `<button data-onclick="promoteUser" data-args="['${escapeHtml(user.email)}']" class="btn-secondary" style="padding: 5px 10px; font-size: 12px;">Promote</button>` : ''}
                        </td>
                    </tr>
                `).join('');

                updateUserPagination(data.currentPage, data.totalPages);
            } catch (error) {
                console.error('Error loading users:', error);
                tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: red; padding: 20px;">Error loading users</td></tr>';
            }
        }

        function updateUserPagination(current, total) {
            document.getElementById('userPageInfo').textContent = `Page ${current} of ${total}`;
            document.getElementById('prevUserPage').disabled = current <= 1;
            document.getElementById('prevUserPage').onclick = () => loadUsers(current - 1);
            document.getElementById('nextUserPage').disabled = current >= total;
            document.getElementById('nextUserPage').onclick = () => loadUsers(current + 1);
        }

        async function promoteUser(email) {
            if(!confirm(`Are you sure you want to promote ${email} to Admin?`)) return;
            const user = getCurrentUser();
            try {
                const response = await fetch(`${API_BASE_URL}/users/promote`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-User-ID': user.userId },
                    body: JSON.stringify({ email })
                });
                if(response.ok) {
                    showSuccess('User promoted successfully');
                    loadUsers(currentUserPage);
                } else {
                    showError('Failed to promote user');
                }
            } catch(e) {
                showError(e.message);
            }
        }

        // --- MESSAGE FUNCTIONS ---
        async function loadMessages() {
            const container = document.getElementById('messagesContainer');
            try {
                const response = await fetch(`${API_BASE_URL}/contact`);
                const messages = await response.json();

                updateBadgeCount(messages);
                
                if (messages.length === 0) {
                    container.innerHTML = '<p style="text-align:center; color:#999;">No messages found.</p>';
                    return;
                }

                container.innerHTML = messages.map(msg => {
                    const safeId = escapeHtml(msg._id);
                    const safeName = escapeHtml(msg.name);
                    const safeEmail = escapeHtml(msg.email);
                    const safeMessage = escapeHtml(msg.message);
                    return `
                    <div style="background:${msg.read ? 'var(--bg-primary)' : 'var(--bg-card)'}; border:1px solid ${msg.read ? 'var(--border)' : 'var(--primary)'}; border-left: 4px solid ${msg.read ? 'transparent' : 'var(--primary)'}; padding:15px; margin-bottom:10px; border-radius:5px; display: flex; gap: 15px;">
                        <div style="display: flex; align-items: flex-start; padding-top: 5px;">
                            <input type="checkbox" class="message-checkbox" name="messageIds" value="${safeId}" style="width: 18px; height: 18px; cursor: pointer;">
                        </div>
                        <div style="flex: 1;">
                            <div style="display:flex; justify-content:space-between; margin-bottom:5px;">
                                <strong>${safeName} <span style="color:#666; font-weight:normal;">(${safeEmail})</span></strong>
                                <small style="color:#999;">${new Date(msg.date).toLocaleString()}</small>
                            </div>
                            <p style="margin:10px 0; color:#333;">${safeMessage}</p>
                            <div style="display:flex; gap:10px;">
                                ${!msg.read ? `<button data-onclick="markAsRead" data-args="['${safeId}']" class="btn-secondary" style="padding:5px 10px; font-size:12px; background:#fff; border:1px solid #ccc;">Mark as Read</button>` : ''}
                                <a href="mailto:${safeEmail}?subject=Re: Inquiry via mcqlala&body=Hi ${encodeURIComponent(msg.name)},%0D%0A%0D%0ARegarding your message:%0D%0A%22${encodeURIComponent(msg.message)}%22%0D%0A%0D%0A" class="btn-secondary" style="padding:5px 10px; font-size:12px; text-decoration:none; display:inline-flex; align-items:center; justify-content:center; background:#667eea; color:white; border:none;"><i class="fa-solid fa-reply" style="margin-right:5px;"></i> Reply</a>
                                <button data-onclick="deleteMessage" data-args="['${safeId}']" class="delete-btn" style="padding:5px 10px; font-size:12px;">Delete</button>
                            </div>
                        </div>
                    </div>
                `}).join('');
            } catch (e) { container.innerHTML = '<p style="color:red">Error loading messages</p>'; }
        }

        function updateBadgeCount(messages) {
            const unread = messages.filter(m => !m.read).length;
            const badge = document.getElementById('msgBadge');
            if (unread > 0) {
                badge.textContent = unread;
                badge.style.display = 'inline-block';
            } else {
                badge.style.display = 'none';
            }
        }

        async function markAsRead(id) {
            const user = getCurrentUser();
            await fetch(`${API_BASE_URL}/contact/${id}/read`, { 
                method: 'PUT',
                headers: { 'X-User-ID': user.userId }
            });
            loadMessages();
        }

        async function deleteMessage(id) {
            if(!confirm('Delete this message?')) return;
            const user = getCurrentUser();
            await fetch(`${API_BASE_URL}/contact/${id}`, { 
                method: 'DELETE',
                headers: { 'X-User-ID': user.userId }
            });
            loadMessages();
        }

        function toggleSelectAllMessages(checkbox) {
            const checkboxes = document.querySelectorAll('.message-checkbox');
            checkboxes.forEach(cb => cb.checked = checkbox.checked);
        }

        async function deleteSelectedMessages() {
            const checkboxes = document.querySelectorAll('.message-checkbox:checked');
            const ids = Array.from(checkboxes).map(cb => cb.value);
            const user = getCurrentUser();
            
            if (ids.length === 0) {
                showError('Please select messages to delete.');
                return;
            }

            if (!confirm(`Are you sure you want to delete ${ids.length} messages?`)) return;

            try {
                const response = await fetch(`${API_BASE_URL}/contact/bulk-delete`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-User-ID': user.userId },
                    body: JSON.stringify({ ids })
                });

                if (response.ok) {
                    showSuccess('Messages deleted successfully');
                    document.getElementById('selectAllMessages').checked = false;
                    loadMessages();
                } else {
                    showError('Failed to delete messages');
                }
            } catch (e) {
                showError(e.message);
            }
        }

        function fillWebsiteSettings(form, settings) {
            for (const field of form.querySelectorAll('input[name]')) {
                field.value = settings[field.name] ?? '';
            }
        }

        async function loadWebsiteSettings() {
            const form = document.getElementById('siteControlsForm');
            if (form.dataset.state) return;
            const status = document.getElementById('siteControlsStatus');
            form.dataset.state = 'loading';
            status.textContent = 'Loading website settings…';
            try {
                const response = await fetch(`${API_BASE_URL}/settings`);
                if (!response.ok) throw new Error('Could not load website settings. Select Settings to retry.');
                fillWebsiteSettings(form, await response.json());
                form.dataset.state = 'ready';
                form.querySelector('button').disabled = false;
                status.textContent = '';
            } catch (error) {
                delete form.dataset.state;
                status.textContent = error.message;
            }
        }

        async function saveWebsiteSettings(event) {
            event.preventDefault();
            const form = event.currentTarget;
            const button = form.querySelector('button');
            if (button.disabled) return;
            const status = document.getElementById('siteControlsStatus');
            button.disabled = true;
            status.textContent = 'Saving website settings…';
            try {
                const response = await fetch(`${API_BASE_URL}/settings`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(Object.fromEntries(new FormData(form)))
                });
                const settings = await response.json();
                if (!response.ok) throw new Error(settings.message);
                fillWebsiteSettings(form, settings);
                status.textContent = 'Website settings saved.';
            } catch (error) {
                status.textContent = error.message || 'Could not save website settings.';
            } finally {
                button.disabled = false;
            }
        }

        async function changeAdminPassword() {
            const newPassword = document.getElementById('newAdminPassword').value;
            if (!newPassword) return showError('Please enter a new password');
            const user = getCurrentUser();
            
            try {
                const response = await fetch(`${API_BASE_URL}/users/change-password`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-User-ID': user.userId },
                    body: JSON.stringify({ userId: user.userId, newPassword })
                });
                
                const data = await response.json();
                if (response.ok) {
                    showSuccess('Password updated successfully');
                    document.getElementById('newAdminPassword').value = '';
                } else {
                    showError(data.message || 'Failed to update password');
                }
            } catch (e) {
                showError(e.message);
            }
        }

        async function loadPdfs() {
            try {
                const response = await fetch(`${API_BASE_URL}/pdfs`);
                if (!response.ok) throw new Error('Could not load PDFs');
                const pdfs = await response.json();
                const container = document.getElementById('pdfsList');
                if (pdfs.length === 0) {
                    container.innerHTML = '<p style="color: #999;">No PDFs uploaded yet</p>';
                    return;
                }
                container.innerHTML = pdfs.map(pdf => {
                    const safeUrl = escapeHtml(pdf.url);
                    const safeName = escapeHtml(pdf.name);
                    const safeId = escapeHtml(pdf._id);
                    return `
                    <div style="display: flex; justify-content: space-between; align-items: center; padding: 12px; border: 1px solid #ddd; border-radius: 6px; margin-bottom: 10px; background: #fff;">
                        <div style="display: flex; align-items: center; gap: 10px;">
                            <i class="fa-solid fa-file-pdf" style="color: #e74c3c; font-size: 24px;"></i>
                            <div>
                                <a href="${safeUrl}" target="_blank" style="color: #333; font-weight: 500; text-decoration: none;">${safeName}</a>
                                <p style="color: #666; font-size: 12px; margin: 0;">${new Date(pdf.uploadedAt).toLocaleString()}</p>
                            </div>
                        </div>
                        <button data-onclick="deletePdf" data-args="['${safeId}']" class="delete-btn" style="padding: 6px 12px;"><i class="fa-solid fa-trash"></i> Delete</button>
                    </div>
                `}).join('');
            } catch (e) {
                document.getElementById('pdfsList').innerHTML = '<p style="color: red;">Failed to load PDFs</p>';
            }
        }

        async function deletePdf(id) {
            if (!confirm('Delete this PDF?')) return;
            const user = getCurrentUser();
            try {
                const response = await fetch(`${API_BASE_URL}/pdfs/${id}`, { 
                    method: 'DELETE',
                    headers: { 'X-User-ID': user.userId }
                });
                if (response.ok) {
                    showSuccess('PDF deleted');
                    loadPdfs();
                } else {
                    showError('Failed to delete');
                }
            } catch (e) {
                showError(e.message);
            }
        }

        // PDF Upload Function
        window.uploadPdf = async function() {
            const fileInput = document.getElementById('pdfFile');
            const file = fileInput.files[0];
            
            if (!file) {
                showError('Please select a PDF file first');
                return;
            }

            if (file.size > 10 * 1024 * 1024) {
                showError('PDFs must be 10 MB or smaller.');
                return;
            }
            
            const formData = new FormData();
            formData.append('pdf', file);
            const user = getCurrentUser();
            
            const submitBtn = document.querySelector('#uploadPdfForm .btn-primary');
            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.textContent = 'Uploading...';
            }
            
            try {
                const response = await fetch(`${API_BASE_URL}/pdfs`, {
                    method: 'POST',
                    headers: { 'X-User-ID': user.userId },
                    body: formData
                });
                
                const result = await response.json().catch(() => ({ message: 'Invalid response' }));
                
                if (response.ok) {
                    showSuccess('PDF uploaded successfully');
                    fileInput.value = '';
                    loadPdfs();
                } else {
                    showError(result.message || 'Upload failed (Status: ' + response.status + ')');
                }
            } catch (e) {
                showError('Upload error: ' + e.message);
            } finally {
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = '<i class="fa-solid fa-upload"></i> Upload PDF';
                }
            }
        };

    // ========== MCQ Verification ==========

    let verifyPollInterval = null;

    function loadVerifyCategories() {
        const select = document.getElementById('verifyCategory');
        if (!select) return;
        const current = select.value;
        select.innerHTML = '<option value="">All Categories</option>';
        const categories = Object.keys(siteStructure).sort();
        categories.forEach(cat => {
            select.add(new Option(cat, cat));
        });
        if (current) select.value = current;
    }

    window.loadVerifyTopics = function loadVerifyTopics() {
        const category = document.getElementById('verifyCategory').value;
        const topicSelect = document.getElementById('verifyTopic');
        if (!topicSelect) return;
        const current = topicSelect.value;
        topicSelect.innerHTML = '<option value="">All Topics</option>';
        if (!category || !siteStructure[category]) return;
        const topics = siteStructure[category].sort();
        topics.forEach(topic => {
            topicSelect.add(new Option(topic, topic));
        });
        if (current && topics.includes(current)) topicSelect.value = current;
    }

    window.loadMCQVerifyStatus = async function loadMCQVerifyStatus() {
        loadVerifyCategories();

        try {
            const res = await fetch(`${API_BASE_URL}/verify-mcqs/checkpoint`);
            const data = await res.json();
            if (data.exists) {
                if (data.category) {
                    const catSelect = document.getElementById('verifyCategory');
                    if (catSelect) { catSelect.value = data.category; loadVerifyTopics(); }
                }
                if (data.topic) {
                    const topicSelect = document.getElementById('verifyTopic');
                    if (topicSelect) topicSelect.value = data.topic;
                }
                if (data.processedCount > 0 && data.totalMcqs > 0) {
                    const done = data.processedCount >= data.totalMcqs;
                    if (!done) {
                        document.getElementById('startVerifyBtn').innerHTML = '<i class="fa-solid fa-play"></i> Resume Verification';
                    }
                }
            }
        } catch (_e) { /* no checkpoint */ }

        try {
            const res = await fetch(`${API_BASE_URL}/verify-mcqs/progress`);
            const data = await res.json();
            if (data.running) {
                document.getElementById('verifyStatus').style.display = 'block';
                document.getElementById('startVerifyBtn').disabled = true;
                document.getElementById('startVerifyBtn').innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Running...';
                document.getElementById('verifyCategory').disabled = true;
                document.getElementById('verifyTopic').disabled = true;
                updateVerifyUI(data);
                startVerifyPolling();
            } else if (data.processed > 0) {
                document.getElementById('verifyStatus').style.display = 'block';
                updateVerifyUI(data);
                document.getElementById('viewReportBtn').style.display = 'inline-flex';
                document.getElementById('downloadReportBtn').style.display = 'inline-flex';
            }
        } catch (_e) { /* no progress */ }
    };

    window.startMCQVerification = async function startMCQVerification() {
        const btn = document.getElementById('startVerifyBtn');
        const category = document.getElementById('verifyCategory').value;
        const topic = document.getElementById('verifyTopic').value;
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Starting...';
        document.getElementById('verifyCategory').disabled = true;
        document.getElementById('verifyTopic').disabled = true;

        try {
            const res = await fetch(`${API_BASE_URL}/verify-mcqs/start`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ category: category || null, topic: topic || null })
            });
            const data = await res.json();
            if (res.ok) {
                document.getElementById('verifyStatus').style.display = 'block';
                document.getElementById('verifyStatusText').textContent = 'Status: Running';
                btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Running...';
                startVerifyPolling();
            } else {
                showError(data.error || 'Failed to start');
                btn.disabled = false;
                btn.innerHTML = '<i class="fa-solid fa-play"></i> Start Verification';
                document.getElementById('verifyCategory').disabled = false;
                document.getElementById('verifyTopic').disabled = false;
            }
        } catch (e) {
            showError('Error: ' + e.message);
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-play"></i> Start Verification';
            document.getElementById('verifyCategory').disabled = false;
            document.getElementById('verifyTopic').disabled = false;
        }
    };

    function startVerifyPolling() {
        if (verifyPollInterval) clearInterval(verifyPollInterval);
        verifyPollInterval = setInterval(pollVerifyProgress, 10000);
        pollVerifyProgress();
    }

    async function pollVerifyProgress() {
        try {
            const res = await fetch(`${API_BASE_URL}/verify-mcqs/progress`);
            const data = await res.json();
            updateVerifyUI(data);
            if (!data.running && data.processed > 0) {
                clearInterval(verifyPollInterval);
                verifyPollInterval = null;
                document.getElementById('startVerifyBtn').disabled = false;
                document.getElementById('startVerifyBtn').innerHTML = '<i class="fa-solid fa-play"></i> Start Verification';
                document.getElementById('verifyCategory').disabled = false;
                document.getElementById('verifyTopic').disabled = false;
                document.getElementById('viewReportBtn').style.display = 'inline-flex';
                document.getElementById('downloadReportBtn').style.display = 'inline-flex';
                loadMCQVerifyReport();
            }
        } catch (_e) { /* ignore poll errors */ }
    }

    function updateVerifyUI(data) {
        const total = data.total || 0;
        const processed = data.processed || 0;
        const percent = total > 0 ? ((processed / total) * 100).toFixed(1) : 0;
        document.getElementById('verifyProgressBar').style.width = percent + '%';
        document.getElementById('verifyProcessed').textContent = processed;
        document.getElementById('verifyTotal').textContent = total;
        document.getElementById('verifyMatched').textContent = data.matched || 0;
        document.getElementById('verifyMismatched').textContent = data.mismatched || 0;
        document.getElementById('verifyErrors').textContent = data.errors || 0;
        document.getElementById('verifyElapsed').textContent = data.elapsed || '';
        const filterLabel = data.filterLabel || 'All MCQs';
        const statusPrefix = data.running ? 'Verifying' : 'Verified';
        document.getElementById('verifyStatusText').textContent = data.running
            ? `${statusPrefix}: ${filterLabel}`
            : `Complete — ${filterLabel}`;
    }

    window.loadMCQVerifyReport = async function loadMCQVerifyReport() {
        try {
            const res = await fetch(`${API_BASE_URL}/verify-mcqs/report-data`);
            if (!res.ok) {
                document.getElementById('verifyReportSection').style.display = 'none';
                return;
            }
            const report = await res.json();
            const mismatches = report.mismatches || [];
            const container = document.getElementById('verifyReportList');
            if (mismatches.length === 0) {
                container.innerHTML = '<p style="color: #2ecc71; padding: 15px; background: var(--bg-primary); border-radius: 8px;">All MCQ answers match! No issues found.</p>';
            } else {
                let html = `
                    <div style="display: flex; gap: 10px; align-items: center; margin-bottom: 15px; padding: 10px; background: var(--bg-primary); border-radius: 8px;">
                        <label style="display: flex; align-items: center; gap: 5px; cursor: pointer; font-size: 14px;">
                            <input type="checkbox" id="selectAllMismatches" data-onchange="toggleSelectAllMismatches" data-args="[this]" style="width: 16px; height: 16px; cursor: pointer;"> Select All
                        </label>
                        <button data-onclick="deleteSelectedMismatches" class="delete-btn" style="padding: 6px 14px; font-size: 13px;"><i class="fa-solid fa-trash"></i> Delete Selected</button>
                        <span id="selectedCount" style="font-size: 13px; color: var(--text-muted);"></span>
                    </div>
                `;
                html += mismatches.map((m, i) => `
                    <div id="mismatch-${i}" style="padding: 15px; background: var(--bg-primary); border: 1px solid var(--border); border-radius: 8px; margin-bottom: 10px; border-left: 4px solid #e74c3c;">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                            <div style="display: flex; align-items: center; gap: 10px;">
                                <input type="checkbox" class="mismatch-checkbox" value="${m.id}" data-index="${i}" data-onchange="updateSelectedCount" style="width: 16px; height: 16px; cursor: pointer;">
                                <span style="font-weight: 600; color: var(--primary);">#${m.questionNumber || (i + 1)}</span>
                            </div>
                            <span style="font-size: 12px; color: var(--text-muted);">${escapeHtml(m.category)} &gt; ${escapeHtml(m.topic)}</span>
                        </div>
                        <p style="margin: 0 0 10px 0; font-weight: 500;">${escapeHtml(m.question)}</p>
                        <div style="display: flex; gap: 20px; font-size: 13px; flex-wrap: wrap; margin-bottom: 10px;">
                            <div style="padding: 6px 10px; background: rgba(231,76,60,0.1); border-radius: 4px;">
                                <span style="color: #e74c3c;">Stored:</span>
                                <strong>${escapeHtml(m.storedAnswerText)}</strong> (index ${m.storedAnswerIndex})
                            </div>
                            <div style="padding: 6px 10px; background: rgba(46,204,113,0.1); border-radius: 4px;">
                                <span style="color: #2ecc71;">AI says:</span>
                                <strong>${escapeHtml(m.aiSuggestedText)}</strong> (index ${m.aiSuggestedIndex})
                            </div>
                        </div>
                        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                            <button data-onclick="fixMismatchMCQ" data-args="['${m.id}', ${m.aiSuggestedIndex}, ${i}]" style="padding: 5px 12px; background: #2ecc71; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 12px;"><i class="fa-solid fa-check"></i> Fix Answer</button>
                            <button data-onclick="editMismatchMCQ" data-args="['${m.id}']" style="padding: 5px 12px; background: #3498db; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 12px;"><i class="fa-solid fa-edit"></i> Edit</button>
                            <button data-onclick="deleteMismatchMCQ" data-args="['${m.id}', ${i}]" style="padding: 5px 12px; background: #e74c3c; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 12px;"><i class="fa-solid fa-trash"></i> Delete</button>
                        </div>
                    </div>
                `).join('');
                container.innerHTML = html;
            }
            document.getElementById('verifyReportSection').style.display = 'block';
        } catch (e) {
            document.getElementById('verifyReportSection').style.display = 'none';
        }
    };

    window.toggleSelectAllMismatches = function(checkbox) {
        document.querySelectorAll('.mismatch-checkbox').forEach(cb => { cb.checked = checkbox.checked; });
        updateSelectedCount();
    };

    window.updateSelectedCount = function() {
        const count = document.querySelectorAll('.mismatch-checkbox:checked').length;
        const el = document.getElementById('selectedCount');
        if (el) el.textContent = count > 0 ? `${count} selected` : '';
    };

    window.fixMismatchMCQ = async function(id, newAnswerIndex, index) {
        if (!confirm('Update this question\'s answer to what AI suggests?')) return;
        try {
            const response = await fetch(`${API_BASE_URL}/mcqs/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ correctAnswer: newAnswerIndex })
            });
            if (response.ok) {
                const card = document.getElementById('mismatch-' + index);
                if (card) {
                    card.style.borderLeftColor = '#2ecc71';
                    const storedDiv = card.querySelector('div > div');
                    if (storedDiv) {
                        const strongEl = storedDiv.querySelector('strong');
                        if (strongEl) strongEl.textContent = card.querySelectorAll('strong')[1].textContent;
                    }
                }
                showSuccess('Answer fixed!');
                loadStats();
            } else {
                showError('Failed to update answer');
            }
        } catch (e) {
            showError('Error: ' + e.message);
        }
    };

    window.editMismatchMCQ = function(id) {
        document.querySelectorAll('.tab-content').forEach(tab => tab.classList.remove('active'));
        document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
        document.getElementById('view-mcqs').classList.add('active');
        document.querySelector('[data-tab="view-mcqs"]').classList.add('active');
        window.editMCQ(id);
    };

    window.deleteMismatchMCQ = async function(id, index) {
        if (!confirm('Delete this question permanently?')) return;
        try {
            const response = await fetch(`${API_BASE_URL}/mcqs/${id}`, { method: 'DELETE' });
            if (response.ok) {
                const card = document.getElementById('mismatch-' + index);
                if (card) card.remove();
                showSuccess('Question deleted!');
                loadStats();
            } else {
                showError('Failed to delete');
            }
        } catch (e) {
            showError('Error: ' + e.message);
        }
    };

    window.deleteSelectedMismatches = async function() {
        const checkboxes = document.querySelectorAll('.mismatch-checkbox:checked');
        const ids = Array.from(checkboxes).map(cb => cb.value);
        if (ids.length === 0) { showError('Select questions to delete.'); return; }
        if (!confirm(`Delete ${ids.length} question(s) permanently?`)) return;
        try {
            const response = await fetch(`${API_BASE_URL}/mcqs/bulk-delete`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ids })
            });
            if (response.ok) {
                ids.forEach(id => {
                    const cb = document.querySelector(`.mismatch-checkbox[value="${id}"]`);
                    if (cb) cb.closest('[id^="mismatch-"]').remove();
                });
                showSuccess(`${ids.length} question(s) deleted!`);
                loadStats();
            } else {
                showError('Failed to delete');
            }
        } catch (e) {
            showError('Error: ' + e.message);
        }
    };
