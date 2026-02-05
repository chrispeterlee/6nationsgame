let currentUser = null;
let isAdmin = false;
let currentRoundData = null;
let userPicks = {};

// Auth state observer
auth.onAuthStateChanged((user) => {
    if (user) {
        currentUser = user;
        isAdmin = (user.email === ADMIN_EMAIL);
        showApp();
        loadUserData();
        loadCurrentRound();
        loadLeaderboard();
        loadRoundSelects();
    } else {
        currentUser = null;
        isAdmin = false;
        showLogin();
    }
});

// Screen Management
function showLogin() {
    document.getElementById('loginScreen').classList.remove('hidden');
    document.getElementById('signupScreen').classList.add('hidden');
    document.getElementById('appScreen').classList.add('hidden');
}

function showSignup() {
    document.getElementById('loginScreen').classList.add('hidden');
    document.getElementById('signupScreen').classList.remove('hidden');
    document.getElementById('appScreen').classList.add('hidden');
}

function showApp() {
    document.getElementById('loginScreen').classList.add('hidden');
    document.getElementById('signupScreen').classList.add('hidden');
    document.getElementById('appScreen').classList.remove('hidden');
    
    if (isAdmin) {
        document.getElementById('adminControls').classList.remove('hidden');
    } else {
        document.getElementById('adminControls').classList.add('hidden');
    }
}

// Authentication
async function login() {
    const email = document.getElementById('loginEmail').value;
    const password = document.getElementById('loginPassword').value;
    const errorDiv = document.getElementById('loginError');
    
    try {
        await auth.signInWithEmailAndPassword(email, password);
        errorDiv.textContent = '';
    } catch (error) {
        errorDiv.textContent = error.message;
    }
}

async function signup() {
    const username = document.getElementById('signupUsername').value;
    const email = document.getElementById('signupEmail').value;
    const password = document.getElementById('signupPassword').value;
    const errorDiv = document.getElementById('signupError');
    
    if (!username) {
        errorDiv.textContent = 'Please enter a display name';
        return;
    }
    
    try {
        const userCredential = await auth.createUserWithEmailAndPassword(email, password);
        
        // Set display name
        await userCredential.user.updateProfile({
            displayName: username
        });
        
        // Initialize user data in database
        await database.ref('users/' + userCredential.user.uid).set({
            username: username,
            email: email,
            totalPoints: 0,
            created: Date.now()
        });
        
        errorDiv.textContent = '';
    } catch (error) {
        errorDiv.textContent = error.message;
    }
}

function logout() {
    auth.signOut();
}

// Load user data
async function loadUserData() {
    if (!currentUser) return;
    
    document.getElementById('currentUser').textContent = currentUser.displayName || currentUser.email;
    
    // Ensure user exists in database
    const userRef = database.ref('users/' + currentUser.uid);
    const snapshot = await userRef.once('value');
    
    if (!snapshot.exists()) {
        await userRef.set({
            username: currentUser.displayName || currentUser.email,
            email: currentUser.email,
            totalPoints: 0,
            created: Date.now()
        });
    }
}

// Admin: Create Round
async function createRound() {
    const roundNumber = document.getElementById('roundNumber').value;
    
    if (!roundNumber) {
        alert('Please enter a round number');
        return;
    }
    
    const matches = [];
    for (let i = 1; i <= 3; i++) {
        const home = document.getElementById(`match${i}Home`).value;
        const away = document.getElementById(`match${i}Away`).value;
        const spread = parseFloat(document.getElementById(`match${i}Spread`).value);
        
        if (!home || !away || isNaN(spread)) {
            alert(`Please fill in all fields for Match ${i}`);
            return;
        }
        
        matches.push({
            homeTeam: home,
            awayTeam: away,
            spread: spread
        });
    }
    
    try {
        await database.ref('rounds/' + roundNumber).set({
            roundNumber: parseInt(roundNumber),
            matches: matches,
            status: 'open',
            created: Date.now()
        });
        
        alert('Round created successfully!');
        
        // Clear inputs
        document.getElementById('roundNumber').value = '';
        for (let i = 1; i <= 3; i++) {
            document.getElementById(`match${i}Home`).value = '';
            document.getElementById(`match${i}Away`).value = '';
            document.getElementById(`match${i}Spread`).value = '';
        }
        
        loadCurrentRound();
        loadRoundSelects();
    } catch (error) {
        alert('Error creating round: ' + error.message);
    }
}

// Load current round
async function loadCurrentRound() {
    const roundsRef = database.ref('rounds').orderByChild('status').equalTo('open');
    const snapshot = await roundsRef.once('value');
    
    const roundsDiv = document.getElementById('roundMatches');
    roundsDiv.innerHTML = '';
    
    if (!snapshot.exists()) {
        roundsDiv.innerHTML = '<div class="info-box">📅 No active round at the moment. The admin will post the next round soon. Check back later!</div>';
        document.getElementById('submitPicksBtn').classList.add('hidden');
        return;
    }
    
    // Get the first open round
    let openRound = null;
    snapshot.forEach((childSnapshot) => {
        if (!openRound) {
            openRound = {
                id: childSnapshot.key,
                ...childSnapshot.val()
            };
        }
    });
    
    if (!openRound) {
        roundsDiv.innerHTML = '<div class="info-box">📅 No active round at the moment. The admin will post the next round soon. Check back later!</div>';
        document.getElementById('submitPicksBtn').classList.add('hidden');
        return;
    }
    
    currentRoundData = openRound;
    
    // Check if user has already submitted picks
    const userPicksRef = database.ref(`picks/${openRound.id}/${currentUser.uid}`);
    const userPicksSnapshot = await userPicksRef.once('value');
    const hasSubmitted = userPicksSnapshot.exists();
    
    roundsDiv.innerHTML = `<h3>Round ${openRound.roundNumber}</h3>`;
    
    openRound.matches.forEach((match, index) => {
        const matchDiv = document.createElement('div');
        matchDiv.className = 'match';
        
        let pickInfo = '';
        if (hasSubmitted) {
            const userPick = userPicksSnapshot.val();
            const matchPick = userPick.picks[index];
            const isConfidence = userPick.confidencePick === index;
            pickInfo = `
                <div style="margin-top: 1rem; padding: 0.5rem; background: #e8f5e9; border-radius: 5px;">
                    <strong>Your pick:</strong> ${matchPick}
                    ${isConfidence ? '⭐ <strong>(Confidence Pick)</strong>' : ''}
                </div>
            `;
        }
        
        matchDiv.innerHTML = `
            <div class="match-header">Match ${index + 1}</div>
            <div class="match-teams">
                <div class="team">${match.homeTeam}</div>
                <div class="vs">vs</div>
                <div class="team">${match.awayTeam}</div>
            </div>
            <div class="spread">Spread: ${match.spread > 0 ? '+' : ''}${match.spread}</div>
            ${!hasSubmitted ? `
                <div class="pick-options">
                    <label>
                        <input type="radio" name="match${index}" value="${match.homeTeam}" required>
                        ${match.homeTeam}
                    </label>
                    <label>
                        <input type="radio" name="match${index}" value="${match.awayTeam}" required>
                        ${match.awayTeam}
                    </label>
                </div>
                <div class="confidence-pick">
                    <label>
                        <input type="radio" name="confidence" value="${index}">
                        Make this my confidence pick (double points)
                    </label>
                </div>
            ` : pickInfo}
        `;
        
        roundsDiv.appendChild(matchDiv);
    });
    
    if (hasSubmitted) {
        roundsDiv.innerHTML += '<div class="success-message">✓ You have submitted your picks for this round! Results will be posted after the matches.</div>';
        document.getElementById('submitPicksBtn').classList.add('hidden');
    } else {
        document.getElementById('submitPicksBtn').classList.remove('hidden');
    }
}

// Submit picks
async function submitPicks() {
    if (!currentRoundData) return;
    
    const picks = [];
    let confidencePick = null;
    
    // Collect picks
    for (let i = 0; i < currentRoundData.matches.length; i++) {
        const selected = document.querySelector(`input[name="match${i}"]:checked`);
        if (!selected) {
            alert(`Please make a pick for Match ${i + 1}`);
            return;
        }
        picks.push(selected.value);
    }
    
    // Get confidence pick
    const confidenceSelected = document.querySelector('input[name="confidence"]:checked');
    if (!confidenceSelected) {
        alert('Please select a confidence pick');
        return;
    }
    confidencePick = parseInt(confidenceSelected.value);
    
    try {
        await database.ref(`picks/${currentRoundData.id}/${currentUser.uid}`).set({
            picks: picks,
            confidencePick: confidencePick,
            username: currentUser.displayName || currentUser.email,
            submitted: Date.now()
        });
        
        alert('Picks submitted successfully!');
        loadCurrentRound();
    } catch (error) {
        alert('Error submitting picks: ' + error.message);
    }
}

// Admin: Load round for scoring
async function loadRoundForScoring() {
    const roundId = document.getElementById('scoreRoundSelect').value;
    if (!roundId) return;
    
    const roundRef = database.ref('rounds/' + roundId);
    const snapshot = await roundRef.once('value');
    const round = snapshot.val();
    
    const scoreInputsDiv = document.getElementById('scoreInputs');
    scoreInputsDiv.innerHTML = '';
    
    round.matches.forEach((match, index) => {
        const inputGroup = document.createElement('div');
        inputGroup.className = 'score-input-group';
        inputGroup.innerHTML = `
            <h3>Match ${index + 1}: ${match.homeTeam} vs ${match.awayTeam}</h3>
            <div class="score-inputs">
                <input type="number" id="score${index}Home" placeholder="${match.homeTeam} Score">
                <input type="number" id="score${index}Away" placeholder="${match.awayTeam} Score">
            </div>
        `;
        scoreInputsDiv.appendChild(inputGroup);
    });
    
    document.getElementById('enterScoresBtn').classList.remove('hidden');
}

// Admin: Enter scores and calculate results
async function enterScores() {
    const roundId = document.getElementById('scoreRoundSelect').value;
    if (!roundId) return;
    
    const roundRef = database.ref('rounds/' + roundId);
    const snapshot = await roundRef.once('value');
    const round = snapshot.val();
    
    const scores = [];
    for (let i = 0; i < round.matches.length; i++) {
        const homeScore = parseInt(document.getElementById(`score${i}Home`).value);
        const awayScore = parseInt(document.getElementById(`score${i}Away`).value);
        
        if (isNaN(homeScore) || isNaN(awayScore)) {
            alert(`Please enter valid scores for Match ${i + 1}`);
            return;
        }
        
        scores.push({ home: homeScore, away: awayScore });
    }
    
    // Calculate results
    const picksRef = database.ref(`picks/${roundId}`);
    const picksSnapshot = await picksRef.once('value');
    
    const results = {};
    
    picksSnapshot.forEach((userSnapshot) => {
        const userId = userSnapshot.key;
        const userPicks = userSnapshot.val();
        let points = 0;
        
        userPicks.picks.forEach((pick, index) => {
            const match = round.matches[index];
            const score = scores[index];
            
            // Calculate winner considering spread
            const homeWithSpread = score.home + match.spread;
            const winner = homeWithSpread > score.away ? match.homeTeam : match.awayTeam;
            
            const isCorrect = pick === winner;
            const isConfidence = userPicks.confidencePick === index;
            
            if (isCorrect) {
                points += isConfidence ? 2 : 1;
            }
        });
        
        results[userId] = {
            points: points,
            picks: userPicks.picks,
            confidencePick: userPicks.confidencePick,
            username: userPicks.username
        };
    });
    
    // Update round with scores and results
    await roundRef.update({
        scores: scores,
        results: results,
        status: 'completed',
        completed: Date.now()
    });
    
    // Update user total points
    for (const userId in results) {
        const userRef = database.ref('users/' + userId);
        const userSnapshot = await userRef.once('value');
        const userData = userSnapshot.val();
        
        await userRef.update({
            totalPoints: (userData.totalPoints || 0) + results[userId].points
        });
    }
    
    alert('Scores entered and results calculated!');
    loadLeaderboard();
    loadCurrentRound();
}

// Load leaderboard
async function loadLeaderboard() {
    const usersRef = database.ref('users').orderByChild('totalPoints');
    const snapshot = await usersRef.once('value');
    
    const users = [];
    snapshot.forEach((childSnapshot) => {
        users.push({
            id: childSnapshot.key,
            ...childSnapshot.val()
        });
    });
    
    // Sort by points descending
    users.sort((a, b) => (b.totalPoints || 0) - (a.totalPoints || 0));
    
    const tbody = document.getElementById('leaderboardBody');
    tbody.innerHTML = '';
    
    users.forEach((user, index) => {
        const row = document.createElement('tr');
        row.innerHTML = `
            <td>${index + 1}</td>
            <td>${user.username}</td>
            <td>${user.totalPoints || 0}</td>
        `;
        tbody.appendChild(row);
    });
}

// Load round selects
async function loadRoundSelects() {
    const roundsRef = database.ref('rounds');
    const snapshot = await roundsRef.once('value');
    
    const historySelect = document.getElementById('historyRoundSelect');
    const scoreSelect = document.getElementById('scoreRoundSelect');
    
    historySelect.innerHTML = '<option value="">Select a round</option>';
    scoreSelect.innerHTML = '<option value="">Select Round</option>';
    
    const rounds = [];
    snapshot.forEach((childSnapshot) => {
        rounds.push({
            id: childSnapshot.key,
            ...childSnapshot.val()
        });
    });
    
    rounds.sort((a, b) => b.roundNumber - a.roundNumber);
    
    rounds.forEach((round) => {
        const option = document.createElement('option');
        option.value = round.id;
        option.textContent = `Round ${round.roundNumber} (${round.status})`;
        historySelect.appendChild(option);
        
        if (isAdmin && round.status === 'open') {
            const scoreOption = document.createElement('option');
            scoreOption.value = round.id;
            scoreOption.textContent = `Round ${round.roundNumber}`;
            scoreSelect.appendChild(scoreOption);
        }
    });
}

// Load round history
async function loadRoundHistory() {
    const roundId = document.getElementById('historyRoundSelect').value;
    if (!roundId) {
        document.getElementById('historyContent').innerHTML = '';
        return;
    }
    
    const roundRef = database.ref('rounds/' + roundId);
    const snapshot = await roundRef.once('value');
    const round = snapshot.val();
    
    const historyDiv = document.getElementById('historyContent');
    historyDiv.innerHTML = `<h3>Round ${round.roundNumber}</h3>`;
    
    if (round.status === 'open') {
        historyDiv.innerHTML += '<div class="info-box">⏳ This round is still in progress. Results will appear here once the admin enters the final scores.</div>';
        return;
    }
    
    round.matches.forEach((match, index) => {
        const score = round.scores[index];
        const homeWithSpread = score.home + match.spread;
        const winner = homeWithSpread > score.away ? match.homeTeam : match.awayTeam;
        
        const matchDiv = document.createElement('div');
        matchDiv.className = 'history-match';
        matchDiv.innerHTML = `
            <strong>Match ${index + 1}:</strong> ${match.homeTeam} vs ${match.awayTeam}<br>
            <strong>Spread:</strong> ${match.spread > 0 ? '+' : ''}${match.spread}<br>
            <strong>Score:</strong> ${match.homeTeam} ${score.home} - ${score.away} ${match.awayTeam}<br>
            <strong>Winner (with spread):</strong> ${winner}
        `;
        historyDiv.appendChild(matchDiv);
    });
    
    // Show all user picks and results
    if (round.results) {
        const resultsDiv = document.createElement('div');
        resultsDiv.innerHTML = '<h3>Results</h3>';
        
        const resultsArray = Object.keys(round.results).map(userId => ({
            userId,
            ...round.results[userId]
        }));
        
        resultsArray.sort((a, b) => b.points - a.points);
        
        resultsArray.forEach((result) => {
            const userDiv = document.createElement('div');
            userDiv.className = 'user-pick';
            
            let picksHtml = '<div class="user-pick-header">' + result.username + ' - ' + result.points + ' points</div>';
            
            result.picks.forEach((pick, index) => {
                const match = round.matches[index];
                const score = round.scores[index];
                const homeWithSpread = score.home + match.spread;
                const winner = homeWithSpread > score.away ? match.homeTeam : match.awayTeam;
                const isCorrect = pick === winner;
                const isConfidence = result.confidencePick === index;
                
                picksHtml += `
                    <div>
                        Match ${index + 1}: <strong>${pick}</strong> 
                        ${isConfidence ? '⭐' : ''}
                        <span class="${isCorrect ? 'correct' : 'incorrect'}">
                            ${isCorrect ? '✓' : '✗'}
                        </span>
                    </div>
                `;
            });
            
            userDiv.innerHTML = picksHtml;
            resultsDiv.appendChild(userDiv);
        });
        
        historyDiv.appendChild(resultsDiv);
    }
}

// Initialize on load
document.addEventListener('DOMContentLoaded', () => {
    // Auth state will trigger the appropriate screen
});
