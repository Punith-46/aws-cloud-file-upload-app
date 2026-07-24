from flask import Flask, request, jsonify, send_from_directory, session
from flask_cors import CORS
from botocore.config import Config
from werkzeug.utils import secure_filename
from werkzeug.security import generate_password_hash, check_password_hash
import boto3
import os
import sqlite3
from datetime import datetime
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__, static_url_path='', static_folder='.')
app.secret_key = os.getenv('FLASK_SECRET_KEY', 'dev-secret-key-change-me')
CORS(app)

required_env = [
    'AWS_REGION',
    'AWS_S3_BUCKET',
    'AWS_ACCESS_KEY_ID',
    'AWS_SECRET_ACCESS_KEY'
]

placeholder_values = {'your-bucket-name', 'your-access-key-id', 'your-secret-access-key', 'us-east-1'}


def has_real_value(value):
    return bool(value) and value.strip().lower() not in {item.lower() for item in placeholder_values}


missing_env = [key for key in required_env if not has_real_value(os.getenv(key))]
UPLOAD_DIR = Path(__file__).parent / 'uploads'
UPLOAD_DIR.mkdir(exist_ok=True)
DB_PATH = Path(__file__).parent / 'users.db'

aws_config = Config(signature_version='s3v4', s3={'addressing_style': 'path'})

s3_session = None
if not missing_env:
    s3_session = boto3.client(
        's3',
        region_name=os.getenv('AWS_REGION'),
        aws_access_key_id=os.getenv('AWS_ACCESS_KEY_ID'),
        aws_secret_access_key=os.getenv('AWS_SECRET_ACCESS_KEY'),
        config=aws_config
    )


def get_db_connection():
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    return connection


def init_db():
    with get_db_connection() as connection:
        connection.execute(
            '''
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                full_name TEXT NOT NULL,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
            '''
        )
        connection.execute(
            '''
            CREATE TABLE IF NOT EXISTS upload_records (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                username TEXT NOT NULL,
                filename TEXT NOT NULL,
                upload_date TEXT NOT NULL,
                file_size INTEGER NOT NULL,
                s3_url TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
            '''
        )
        connection.commit()


init_db()


def get_current_user():
    user_id = session.get('user_id')
    if not user_id:
        return None

    with get_db_connection() as connection:
        row = connection.execute(
            'SELECT id, full_name, username FROM users WHERE id = ?',
            (user_id,)
        ).fetchone()

    return dict(row) if row else None


def get_user_upload_dir(username):
    user_dir = UPLOAD_DIR / secure_filename(username)
    user_dir.mkdir(parents=True, exist_ok=True)
    return user_dir


def insert_upload_record(user_id, username, filename, file_size, s3_url):
    upload_date = datetime.utcnow().strftime('%Y-%m-%d %H:%M:%S')
    with get_db_connection() as connection:
        connection.execute(
            '''
            INSERT INTO upload_records (user_id, username, filename, upload_date, file_size, s3_url)
            VALUES (?, ?, ?, ?, ?, ?)
            ''',
            (user_id, username, filename, upload_date, file_size, s3_url)
        )
        connection.commit()


@app.get('/health')
def health():
    return jsonify({"status": "ok"})


@app.get('/me')
def me():
    current_user = get_current_user()
    if not current_user:
        return jsonify({"authenticated": False}), 401

    return jsonify({
        "authenticated": True,
        "user": current_user
    })


@app.post('/register')
def register():
    payload = request.get_json(silent=True) or {}
    full_name = (payload.get('fullName') or '').strip()
    username = (payload.get('username') or '').strip().lower()
    password = payload.get('password') or ''

    if not full_name or not username or not password:
        return jsonify({"error": "Full name, username, and password are required."}), 400

    if len(password) < 6:
        return jsonify({"error": "Password must be at least 6 characters long."}), 400

    with get_db_connection() as connection:
        existing = connection.execute(
            'SELECT id FROM users WHERE username = ?',
            (username,)
        ).fetchone()

        if existing:
            return jsonify({"error": "This username is already taken."}), 409

        password_hash = generate_password_hash(password)
        cursor = connection.execute(
            'INSERT INTO users (full_name, username, password_hash) VALUES (?, ?, ?)',
            (full_name, username, password_hash)
        )
        connection.commit()
        user_id = cursor.lastrowid

    session['user_id'] = user_id
    session['username'] = username

    return jsonify({
        "message": "Account created successfully.",
        "user": {
            "id": user_id,
            "fullName": full_name,
            "username": username
        }
    }), 201


@app.post('/login')
def login():
    payload = request.get_json(silent=True) or {}
    username = (payload.get('username') or '').strip().lower()
    password = payload.get('password') or ''

    if not username or not password:
        return jsonify({"error": "Username and password are required."}), 400

    with get_db_connection() as connection:
        row = connection.execute(
            'SELECT id, full_name, username, password_hash FROM users WHERE username = ?',
            (username,)
        ).fetchone()

    if not row or not check_password_hash(row['password_hash'], password):
        return jsonify({"error": "Invalid username or password."}), 401

    session['user_id'] = row['id']
    session['username'] = row['username']

    return jsonify({
        "message": "Login successful.",
        "user": {
            "id": row['id'],
            "fullName": row['full_name'],
            "username": row['username']
        }
    })


@app.post('/logout')
def logout():
    session.clear()
    return jsonify({"message": "Logged out successfully."})


@app.get('/bucket-info')
def bucket_info():
    current_user = get_current_user()
    return jsonify({
        "bucketName": os.getenv('AWS_S3_BUCKET', 'Not configured'),
        "region": os.getenv('AWS_REGION', 'Not configured'),
        "mode": 'AWS Live Mode' if not missing_env else 'Local Demo Mode',
        "user": current_user['username'] if current_user else None
    })


@app.get('/dashboard-stats')
def dashboard_stats():
    current_user = get_current_user()
    if not current_user:
        return jsonify({"error": "Please log in first."}), 401

    with get_db_connection() as connection:
        total_files = connection.execute('SELECT COUNT(*) AS total FROM upload_records').fetchone()['total']
        total_size = connection.execute('SELECT COALESCE(SUM(file_size), 0) AS total FROM upload_records').fetchone()['total']
        total_users = connection.execute('SELECT COUNT(*) AS total FROM users').fetchone()['total']

    return jsonify({
        "totalUploadedFiles": total_files,
        "totalStorageUsed": total_size,
        "totalUsers": total_users
    })


@app.get('/my-uploads')
def my_uploads():
    current_user = get_current_user()
    if not current_user:
        return jsonify({"error": "Please log in first."}), 401

    with get_db_connection() as connection:
        rows = connection.execute(
            '''
            SELECT id, user_id, username, filename, upload_date, file_size, s3_url
            FROM upload_records
            WHERE user_id = ?
            ORDER BY id DESC
            ''',
            (current_user['id'],)
        ).fetchall()

    return jsonify({
        "uploads": [dict(row) for row in rows]
    })


@app.post('/upload-url')
def upload_url():
    if not get_current_user():
        return jsonify({"error": "Please log in to use the upload dashboard."}), 401

    if missing_env:
        return jsonify({
            "uploadMode": "local",
            "message": "AWS credentials not configured. Using local demo upload mode.",
            "localUploadEndpoint": "/local-upload"
        })

    file_name = request.json.get('fileName', 'upload-file') if request.is_json else 'upload-file'
    content_type = request.json.get('contentType', 'application/octet-stream') if request.is_json else 'application/octet-stream'
    key = f"{session['username']}-{Path(file_name).name.replace(' ', '-')}"

    upload_url = s3_session.generate_presigned_url(
        'put_object',
        Params={
            'Bucket': os.getenv('AWS_S3_BUCKET'),
            'Key': key,
            'ContentType': content_type,
        },
        ExpiresIn=300,
        HttpMethod='PUT'
    )

    return jsonify({
        "uploadMode": "aws",
        "uploadUrl": upload_url,
        "key": key,
        "bucket": os.getenv('AWS_S3_BUCKET')
    })


@app.post('/aws-upload')
def aws_upload():
    if not get_current_user():
        return jsonify({"error": "Please log in to upload files."}), 401

    if 'file' not in request.files:
        return jsonify({"error": "No file provided"}), 400

    if missing_env:
        return jsonify({
            "uploadMode": "local",
            "message": "AWS credentials not configured. Using local demo upload mode.",
            "localUploadEndpoint": "/local-upload"
        })

    uploaded_file = request.files['file']
    if uploaded_file.filename == '':
        return jsonify({"error": "No selected file"}), 400

    safe_name = secure_filename(uploaded_file.filename)
    key = f"{session['username']}-{safe_name.replace(' ', '-')}"
    uploaded_file.stream.seek(0)
    uploaded_file.stream.seek(0, os.SEEK_END)
    file_size = uploaded_file.stream.tell()
    uploaded_file.stream.seek(0)

    s3_session.upload_fileobj(
        uploaded_file.stream,
        os.getenv('AWS_S3_BUCKET'),
        key,
        ExtraArgs={
            'ContentType': uploaded_file.mimetype or 'application/octet-stream'
        }
    )

    s3_url = s3_session.generate_presigned_url(
        'get_object',
        Params={
            'Bucket': os.getenv('AWS_S3_BUCKET'),
            'Key': key,
            'ResponseContentDisposition': f'attachment; filename="{safe_name}"'
        },
        ExpiresIn=3600
    )
    insert_upload_record(get_current_user()['id'], session['username'], safe_name, file_size, s3_url)

    return jsonify({
        "uploadMode": "aws",
        "message": "File uploaded to AWS S3 successfully.",
        "fileName": safe_name,
        "key": key,
        "bucket": os.getenv('AWS_S3_BUCKET'),
        "s3Url": s3_url
    })


@app.post('/local-upload')
def local_upload():
    if not get_current_user():
        return jsonify({"error": "Please log in to upload files."}), 401

    if 'file' not in request.files:
        return jsonify({"error": "No file provided"}), 400

    uploaded_file = request.files['file']
    if uploaded_file.filename == '':
        return jsonify({"error": "No selected file"}), 400

    safe_name = secure_filename(uploaded_file.filename)
    destination = get_user_upload_dir(session['username']) / safe_name
    uploaded_file.save(destination)
    file_size = destination.stat().st_size
    s3_url = f"{request.host_url.rstrip('/')}/uploads/{secure_filename(session['username'])}/{safe_name}"
    insert_upload_record(get_current_user()['id'], session['username'], safe_name, file_size, s3_url)

    return jsonify({
        "uploadMode": "local",
        "message": "File saved locally in your account upload folder.",
        "fileName": safe_name,
        "path": str(destination),
        "s3Url": s3_url
    })


@app.delete('/uploads/<int:record_id>')
def delete_upload(record_id):
    current_user = get_current_user()
    if not current_user:
        return jsonify({"error": "Please log in first."}), 401

    with get_db_connection() as connection:
        row = connection.execute(
            'SELECT id, username, filename, s3_url FROM upload_records WHERE id = ? AND user_id = ?',
            (record_id, current_user['id'])
        ).fetchone()

        if not row:
            return jsonify({"error": "Upload record not found."}), 404

        file_path = get_user_upload_dir(row['username']) / row['filename']
        if file_path.exists():
            file_path.unlink()

        connection.execute(
            'DELETE FROM upload_records WHERE id = ? AND user_id = ?',
            (record_id, current_user['id'])
        )
        connection.commit()

    return jsonify({"message": "Upload deleted successfully."})


@app.route('/uploads/<path:username>/<path:filename>')
def serve_user_upload(username, filename):
    safe_username = secure_filename(username)
    safe_filename = secure_filename(filename)
    user_dir = UPLOAD_DIR / safe_username
    file_path = user_dir / safe_filename

    if not file_path.exists():
        return jsonify({"error": "File not found."}), 404

    return send_from_directory(str(user_dir), safe_filename, as_attachment=False)


@app.route('/')
def index():
    return send_from_directory('.', 'index1.html')


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=3000, debug=True)
