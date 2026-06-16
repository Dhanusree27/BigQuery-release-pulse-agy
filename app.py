from flask import Flask, render_template, jsonify, request
import urllib.request
import xml.etree.ElementTree as ET
import re
import datetime
import time

app = Flask(__name__)

# Simple in-memory cache
# Format: { 'data': [...], 'last_fetched': timestamp }
cache = {
    'data': None,
    'last_fetched': 0
}
CACHE_DURATION = 900  # 15 minutes in seconds

def clean_html_tags(html_str):
    """Strip HTML tags and normalize whitespace for tweet text."""
    if not html_str:
        return ""
    # Replace common HTML block elements with spacing
    text = html_str.replace('<p>', '\n').replace('</p>', '\n')
    text = text.replace('<br>', '\n').replace('<br/>', '\n').replace('<br />', '\n')
    text = text.replace('<li>', '\n- ').replace('</li>', '\n')
    # Strip remaining HTML tags
    text = re.sub(r'<[^<]+?>', '', text)
    # Decode common HTML entities
    text = text.replace('&amp;', '&').replace('&lt;', '<').replace('&gt;', '>').replace('&quot;', '"').replace('&#39;', "'")
    # Normalize multiple newlines and spaces
    text = re.sub(r'\n\s*\n', '\n', text)
    text = re.sub(r' +', ' ', text)
    return text.strip()

def parse_release_notes_feed():
    url = 'https://docs.cloud.google.com/feeds/bigquery-release-notes.xml'
    try:
        # Use a timeout of 10 seconds to avoid blocking indefinitely
        req = urllib.request.Request(
            url, 
            headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/58.0.3029.110 Safari/537.3'}
        )
        with urllib.request.urlopen(req, timeout=10) as response:
            xml_data = response.read()
            
        root = ET.fromstring(xml_data)
        ns = {'atom': 'http://www.w3.org/2005/Atom'}
        
        entries = []
        for entry in root.findall('atom:entry', ns):
            title = entry.find('atom:title', ns).text
            updated_raw = entry.find('atom:updated', ns).text
            link = entry.find('atom:link', ns).attrib.get('href', '')
            content = entry.find('atom:content', ns).text
            
            # Split the HTML content into sub-updates by <h3> tags
            parts = re.split(r'(<h3>.*?</h3>)', content)
            updates = []
            
            current_type = "Update"
            i = 0
            while i < len(parts):
                part = parts[i].strip()
                if not part:
                    i += 1
                    continue
                
                if part.startswith('<h3>') and part.endswith('</h3>'):
                    # Extract the type (e.g. "Feature", "Issue", "Deprecation")
                    current_type = part.replace('<h3>', '').replace('</h3>', '').strip()
                    i += 1
                    # The next part should be the HTML content for this heading
                    if i < len(parts):
                        html_content = parts[i].strip()
                        raw_text = clean_html_tags(html_content)
                        updates.append({
                            'type': current_type,
                            'html': html_content,
                            'text': raw_text
                        })
                else:
                    # Content without a preceding <h3>
                    raw_text = clean_html_tags(part)
                    updates.append({
                        'type': current_type,
                        'html': part,
                        'text': raw_text
                    })
                i += 1
            
            # Ensure each update has a unique ID for selection/references
            for idx, update in enumerate(updates):
                update['id'] = f"{title.replace(' ', '_').replace(',', '')}_{idx}"
                
            entries.append({
                'date': title,
                'updated_raw': updated_raw,
                'link': link,
                'updates': updates
            })
            
        return entries, None
    except Exception as e:
        return None, str(e)

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/release-notes')
def get_release_notes():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    current_time = time.time()
    
    # Check if cache is valid and refresh not forced
    if not force_refresh and cache['data'] is not None and (current_time - cache['last_fetched'] < CACHE_DURATION):
        return jsonify({
            'status': 'success',
            'cached': True,
            'last_fetched': cache['last_fetched'],
            'data': cache['data']
        })
        
    # Fetch fresh data
    data, error = parse_release_notes_feed()
    if error:
        # If fetch fails but we have cached data, return the cached data with a warning
        if cache['data'] is not None:
            return jsonify({
                'status': 'warning',
                'message': f"Failed to refresh: {error}. Returning cached version.",
                'cached': True,
                'last_fetched': cache['last_fetched'],
                'data': cache['data']
            })
        return jsonify({
            'status': 'error',
            'message': f"Failed to fetch release notes: {error}"
        }), 500
        
    # Update cache
    cache['data'] = data
    cache['last_fetched'] = current_time
    
    return jsonify({
        'status': 'success',
        'cached': False,
        'last_fetched': current_time,
        'data': data
    })

if __name__ == '__main__':
    app.run(debug=True, port=5000)
