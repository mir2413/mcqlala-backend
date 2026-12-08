window.addEventListener('DOMContentLoaded', () => {
            const params = new URLSearchParams(window.location.search);
            const score = parseInt(params.get('score')) || 0;
            const total = parseInt(params.get('total')) || 0;
            const percentage = parseFloat(params.get('percentage')) || 0;

            if (typeof loadNavLinks === 'function') {
                loadNavLinks();
            }

            const username = localStorage.getItem('username');
            document.getElementById('username').textContent = username || 'Guest';

            document.getElementById('scoreText').textContent = `${score}/${total}`;
            document.getElementById('percentageText').textContent = `${percentage.toFixed(2)}%`;
            document.getElementById('correctCount').textContent = score;
            document.getElementById('wrongCount').textContent = total - score;
            document.getElementById('accuracyText').textContent = `${percentage.toFixed(2)}%`;
            const stored = params.get('stored');
            if (stored === '1' || stored === '0') {
                const note = document.getElementById('quizHistoryNote');
                note.hidden = false;
                note.textContent = stored === '1'
                    ? 'This quiz is saved in My Learning.'
                    : 'Sign in before your next quiz to save its result in My Learning.';
            }

            let message = '';
            if (percentage >= 80) {
                message = '🎉 Excellent! You have mastered this topic!';
            } else if (percentage >= 60) {
                message = '👍 Good Job! Keep practicing to improve further!';
            } else if (percentage >= 40) {
                message = '📚 Average Performance! Review the topics and try again!';
            } else {
                message = '💪 Keep Trying! Practice more to improve your score!';
            }
            document.getElementById('resultMessage').textContent = message;
        });

        function viewLeaderboard() {
            const topic = new URLSearchParams(window.location.search).get('topic') || 'General Knowledge';
            window.location.href = `leaderboard.html?topic=${topic}`;
        }

        function retakeQuiz() {
            // Check if there was a custom quiz config stored
            const savedConfig = sessionStorage.getItem('lastQuizConfig');
            
            if (savedConfig) {
                // Retake custom quiz with same settings
                try {
                    const config = JSON.parse(savedConfig);
                    if (config && config.isCustomQuiz) {
                        sessionStorage.setItem('customQuizConfig', savedConfig);
                        // Redirect without topic/category params - let quiz page read from config
                        window.location.href = 'quiz.html?custom=true';
                        return;
                    }
                } catch (e) {
                    console.error('Error parsing config:', e);
                }
            }
            
            // Regular quiz - use URL params
            const params = new URLSearchParams(window.location.search);
            const topic = params.get('topic') || 'General Knowledge';
            const category = params.get('category') || 'General';
            window.location.href = `quiz.html?topic=${encodeURIComponent(topic)}&category=${encodeURIComponent(category)}`;
        }

        function goHome() {
            // Don't clear lastQuizConfig - user might want to retake quiz later
            window.location.href = 'index.html';
        }
